export default {
  lessons: {
    'e09-jsonb': {
      read: `
### When to use JSONB
Use it when you receive data whose **shape changes often or differs from row to row**, such as API responses and event payloads, and you want to store it whole for now. PostgreSQL [[jsonb]] breaks the JSON apart and stores it in a binary form, so reads are fast and you can index it. The [[json]] type stores the original text as it is.

### Extracting values: two arrows and their difference
| Operator | Returns | Example |
|---|---|---|
| [[->]] | **jsonb** (when you keep digging) | [[payload -> 'device']] |
| [[->>]] | **text** (when you take out the final value) | [[payload ->> 'action']] |
| [[#>>]] | text, by path in one step | [[payload #>> '{device,os}']] |

The rule: **[[->]] in the middle, [[->>]] at the end.** The extracted value is text, so cast it to use it as a number: [[(payload ->> 'user_id')::int]].

If you extract a key that does not exist, you get **NULL**, not an error. A typo silently gives NULL, so be careful.

### Conditions: containment and existence
| Operator | Meaning | Example |
|---|---|---|
| [[@>]] | The left side contains the right side | [[payload @> '{"action": "purchase"}']] |
| [[?]] | The key exists at the top level | [[payload ? 'utm']] |

Both operators can use a **GIN index**: [[CREATE INDEX … USING gin (payload)]]. In contrast, [[payload ->> 'action' = 'purchase']] is fast only if you build a separate expression index on that expression.

### Unnesting arrays
[[jsonb_array_elements(array)]] turns each array element into **one row**. To use it together with the source row, use a LATERAL join.

~~~sql
FROM api_logs l
CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item
~~~
If one log has 3 items, you get 3 rows. Remember that the **row count grows (the grain changes)**.

### The other direction: rows to JSON
Use [[jsonb_build_object('k', v, …)]] to build an object. Use [[jsonb_agg(x)]] to collect many rows into one array.

> **Promote keys that you query and join often to real columns.** Values inside JSONB have no guaranteed type, no NOT NULL and no foreign key.
`,
      steps: [
        { say: `Let's expand the payload of one log row so it is easy to read. Check which keys exist, which are nested objects and which are arrays.` },
        { say: `Check the difference between -> and ->> by looking at the types. The side with quotes is jsonb.` },
        { say: `A common mistake: comparing a jsonb value from -> with a string. Predict the result before you run it.`, note: `The database tries to read 'purchase' on the right as JSON and fails, because a JSON string needs double quotes. To compare values, extract text with ->>.` },
        { say: `Containment (@>) and key existence (?). You can also query nested objects with containment.` },
        { say: `Unnesting an array: each element of the items array becomes one row. See how many rows the 3,000 logs grow into.` },
      ],
      problems: {
        'e09-p1': {
          prompt: `From **api_logs**, count the logs whose action is 'purchase' by device OS (device.os in the payload). Sort by count descending, then by os.`,
          hints: [`OS: payload -> 'device' ->> 'os'  (-> in the middle, ->> at the end)`, `Filter: payload ->> 'action' = 'purchase'`],
          explain: `Go down a nested object one level at a time with ->, and take out the text with ->> at the end. The path syntax #>> gives the same result.`,
        },
        'e09-p2': {
          prompt: `For logs whose action is 'purchase', **unnest the items array** and compute the total quantity (units) per SKU. Show the top 5. Sort by quantity descending, then by sku.`,
          hints: [`CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item`, `item ->> 'sku', (item ->> 'qty')::int`, `qty comes out as text, so cast it to int before you sum it.`],
          explain: `Unnesting the array changes the grain from "one log" to "one item". If you run count(*) after this, you count items, not logs.`,
        },
        'e09-p3': {
          prompt: `Count logs by traffic source (utm.source in the payload). **Group logs without utm as '(none)'.** Sort by count descending, then by source.`,
          hints: [`A missing key gives NULL: payload #>> '{utm,source}'`, `COALESCE(…, '(none)')`],
          explain: `In semi-structured data, a missing key is common. The extraction returns NULL in that case, so you can use COALESCE to give a default. To tell a missing key from a value that is null, use the ? operator.`,
        },
      },
      paper: { task: `The document below is stored in the doc column (jsonb).

~~~
{
  "user_id": 42,
  "device": {"os": "ios"},
  "items": [{"sku": "P-1", "qty": 2}, {"sku": "P-9", "qty": 1}]
}
~~~

Write down by hand the **result value** and the **result type** (jsonb / text / integer) of each expression.

| Expression | Value | Type |
|---|---|---|
| doc -> 'user_id' | | |
| doc ->> 'user_id' | | |
| doc -> 'device' ->> 'os' | | |
| doc #>> '{items,1,sku}' | | |
| doc ->> 'missing' | | |
| jsonb_array_length(doc -> 'items') | | |

Then write an expression that "extracts the qty of the second item in this document as an integer" in two different ways.` },
    },
    'e10-data-quality': {
      read: `
### A test is a query that returns the violating rows
The convention for data tests is simple: **if the query returns 0 rows, the test passes. If it returns even one row, the test fails.** The returned rows are the list of things to fix. Tools such as dbt work this way.

### Constraints and tests have different roles
- **Constraints** (e01) **stop bad data from getting in.** They check at write time.
- **Tests** **find problems in data that is already in.** You need them where you cannot add constraints: sources where everything is text, consistency between systems, and warehouses that do not enforce PK/FK.

### The five basic tests
| Test | Question | Skeleton |
|---|---|---|
| unique | Is the key duplicated? | [[GROUP BY key HAVING count(*) > 1]] |
| not null | Is a required value empty? | [[WHERE col IS NULL]] |
| accepted values | Is there a value outside the allowed list? | [[WHERE col NOT IN (…)]] |
| relationships | Is there a child without a parent (an orphan)? | [[WHERE NOT EXISTS (parent)]] |
| reconciliation | Do the totals in two places match? | Aggregate both sides to the same grain, then compare |

### Reconciliation
Reconciliation checks that **different tables tell the same fact**, for example "total order amount = total payment amount". The method matters.
1. Aggregate **each** side to the unit you compare on (the order).
2. Then join. If you join first, fan-out inflates the amounts and you get false mismatches.
3. You also need to catch rows that exist on only one side, so use LEFT/FULL JOIN and [[IS DISTINCT FROM]].

### Beware of tests that pass silently
- [[col NOT IN (…)]] gives UNKNOWN when col is NULL, so it is not caught as a violation. Catch NULLs separately with a not null test.
- [[a <> b]] does not catch the row when one side is NULL. Use [[IS DISTINCT FROM]].
- If you check after an INNER JOIN, the rows that dropped out of the join are no longer checked.
- If you compare only row counts, a test passes even when the amounts are wrong. Look at **both the count and the sum**.

> A favorite interview question: "How do you ensure data quality in a pipeline?" Answer in this order: constraints, then the five tests above, then stop the deployment when a test fails.
`,
      steps: [
        { say: `The unique test: is order_ref duplicated in the source feed? The result is not 0 rows, so this test fails.` },
        { say: `The not null and accepted values tests in one query. The reason column shows which row was caught and why.` },
        { say: `The relationships test: do the emails in the feed exist in our customers table? Predict before you run it: how many rows will be caught?`, note: `All of them. The email scheme of this external feed does not match our customers table. The value of the test is that it tells you this before you build a pipeline that joins on email.` },
        { say: `Reconciliation: for completed and refunded orders, does the expected amount (line total + shipping fee) match the payment total? Aggregate both sides by order first, then join.` },
        { say: `We break the data on purpose, then run the same reconciliation again as a "list of violating rows". Checking that your test really catches the problem is part of writing a test.` },
      ],
      problems: {
        'e10-p1': {
          prompt: `**The unique test.** In raw_orders_feed, find the order_ref values that are **still duplicated** after you standardize them with trim and upper case, and show the count (copies). Exclude NULL. Sort by order_ref.`,
          hints: [`GROUP BY the standardized expression: upper(trim(order_ref))`, `HAVING count(*) > 1`],
          explain: `Check uniqueness on the standardized key. If you check the raw value, you miss duplicates that differ only in case or whitespace.`,
        },
        'e10-p2': {
          prompt: `**The relationships test.** The staging table **stg_order_items** has no FK. Find the rows (orphans) whose product_id **does not exist in products**. Sort by order_id, then line_no.`,
          hints: [`Start from the child rows and look for "rows with no parent". This is an anti-join.`, `WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.product_id = s.product_id)`],
          explain: `This does in a query what an FK would do. If you INNER JOIN these orphan rows to products, they silently disappear and revenue goes down. Without a test, nobody knows.`,
        },
        'e10-p3': {
          prompt: `**The reconciliation test.** For completed and refunded orders (status IN ('completed', 'refunded')), find the orders where the expected amount (expected = sum of line revenue + shipping_fee) **differs from** the payment total (paid), **or where there is no payment at all**. If there is no payment, paid is NULL. Sort by order_id.`,
          hints: [`Do not join order_items and payments directly (both have many rows per order). Aggregate each one by order_id first.`, `Put the orders on the left and use LEFT JOIN, so that orders without payments stay.`, `WHERE p.paid IS DISTINCT FROM o.expected. <> misses the rows where paid is NULL.`],
          explain: `It contains all three principles of reconciliation: aggregate both sides to the same grain first, keep rows that exist on one side only with LEFT JOIN, and compare NULLs too with IS DISTINCT FROM.`,
        },
      },
      paper: { task: `1. Cover the paper and write from memory the SQL skeleton of each of the five tests, one or two lines each: unique, not null, accepted values, relationships, reconciliation.

2. Next to each test, write in one sentence what is guaranteed when it returns 0 rows.

3. For each situation below, decide whether to stop it with a **constraint** or to find it with a **test**, and write the reason.
   - An order's status must be one of four fixed values
   - The amount column in the source CSV sometimes contains 'N/A'
   - The daily revenue total in the warehouse must equal the total in the operational DB
   - The number of rows loaded yesterday is half of the usual number or less

4. Write two examples of a "test that passes silently" (one about NULL, one about joins).` },
    },
    'e11-partition-matview': {
      read: `
### Partitioning: split a big table by a key
Logically it is one table. Physically it is several pieces (partitions). The most common kind is a **date RANGE** partition.

~~~sql
CREATE TABLE events_p (…) PARTITION BY RANGE (event_time);
CREATE TABLE events_p_2025_q1 PARTITION OF events_p
  FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');   -- half-open range [from, to)
~~~

What you gain:
- **Partition pruning**: if the WHERE clause has a condition on the partition key, the planner does not read the partitions that cannot match.
- **Cheap deletes**: remove old data at once with [[DROP TABLE partition]] or [[DETACH PARTITION]], instead of DELETE (which works row by row).
- Smaller indexes per partition, and loading or replacing data one partition at a time.

What you pay:
- The PK and UNIQUE constraints must **include the partition key**.
- An INSERT fails if no partition fits the row. Create partitions ahead of time, or add a DEFAULT partition.
- A query without a condition on the partition key reads **all partitions**. It can even become slower.

### A mistake that kills pruning
If you **wrap the partition key in a function**, the planner cannot know the range.

~~~sql
WHERE date_trunc('month', event_time) = '2025-08-01'      -- scans all partitions
WHERE event_time >= '2025-08-01' AND event_time < '2025-09-01'   -- reads one partition only
~~~
The same principle applies to indexes: **leave the column as it is and change the constant side.**

### Views and materialized views
| | VIEW | MATERIALIZED VIEW |
|---|---|---|
| What it stores | The query definition | The query **result** |
| When you query it | Recomputed every time | Reads the stored result (fast) |
| Freshness | Always current | A **past state** until you [[REFRESH]] |

[[REFRESH MATERIALIZED VIEW CONCURRENTLY]] refreshes without blocking reads, but it needs a unique index.

### Swapping safely with transactional DDL
In PostgreSQL, CREATE / ALTER / DROP also run inside a transaction. So you can wrap "build a new table on the side, then swap the names" in **one transaction**. Readers see either the old table or the new table. They never see an empty or half-filled table. If anything fails in the middle, everything rolls back.

> A favorite interview question: "Does partitioning always make queries faster?" No. It helps only when the query filters on the partition key. Also, lifecycle management (deleting old data) is often the bigger reason to partition.
`,
      steps: [
        { say: `Create a table partitioned by quarter with RANGE, and load events into it. Each row goes into the right partition automatically (check it with tableoid).` },
        { say: `Check pruning. Predict before you run it: if you query one month, August, how many partitions will appear in the execution plan?` },
        { say: `Ask the same question again, but wrap the partition key in a function. How does the plan change?`, note: `All four partitions appear. The result is the same, but you read four times as much. In real systems there are hundreds of partitions, so the difference is much larger.` },
        { say: `What happens if you insert a row that has no matching partition?`, note: `"no partition of relation found for row". This is why creating the partition for the next period ahead of time is part of the operations work.` },
        { say: `A materialized view stores the result. If you delete December from the source and then query the view, what do you see? And after REFRESH?`, note: `Before REFRESH, you still see the deleted December. When you use a materialized view, you must always keep track of what point in time a number reflects ("as of when?").` },
      ],
      problems: {
        'e11-p1': {
          prompt: `Create a table **orders_p** partitioned by year with RANGE, and load the data from orders into it.

- Columns: order_id, customer_id, order_ts, status (same types as orders)
- Partition key: order_ts
- Partition names: **orders_p_2023**, **orders_p_2024**, **orders_p_2025**`,
          hints: [`CREATE TABLE orders_p (…) PARTITION BY RANGE (order_ts);`, `CREATE TABLE orders_p_2023 PARTITION OF orders_p FOR VALUES FROM ('2023-01-01') TO ('2024-01-01');`, `The upper bound (TO) is not included. Write January 1 of the next year, not December 31.`],
          explain: `The range is half-open [FROM, TO). If neighboring partitions use the same boundary value, there is no gap and no overlap. If you write December 31 for TO, orders on December 31 have nowhere to go and the INSERT fails.`,
        },
        'e11-p2': {
          prompt: `**events_p**, partitioned by quarter, is ready. The query below gives the right result, but it **scans all four partitions**.

~~~sql
SELECT event_type, count(*) AS events
FROM events_p
WHERE to_char(event_time, 'YYYY-MM') = '2025-08'
GROUP BY event_type;
~~~

Rewrite it so that it gives the same result but **reads only one partition**, and create it as a view named **v_aug_events**. The check query looks at the result of the view, and also at whether the execution plan shows other quarter partitions (scans_other_partitions).`,
          hints: [`CREATE VIEW v_aug_events AS SELECT event_type, count(*) AS events FROM events_p WHERE … GROUP BY event_type;`, `Do not wrap the partition key (event_time) in a function. Leave the column as it is and use a range condition.`, `event_time >= '2025-08-01' AND event_time < '2025-09-01'`],
          explain: `The planner can compare only a condition like "event_time is in this range" with the partition bounds. It has no way to know which partition matches the result of to_char(event_time). This is exactly the same principle as why an index is not used.`,
        },
        'e11-p3': {
          prompt: `The summary table **daily_orders** (day, orders) is stale. It only reflects data up to June 2025. The service is querying it, so you cannot empty the table. Replace it by **building a new table on the side and swapping the names**.

1. Create **daily_orders_new** from scratch for the full period of completed orders (day = order date, orders = number of completed orders)
2. Rename the existing daily_orders to **daily_orders_old**
3. Rename daily_orders_new to **daily_orders**

(The grader runs the three statements in one transaction.)`,
          hints: [`CREATE TABLE daily_orders_new AS SELECT order_ts::date AS day, count(*) AS orders FROM orders WHERE status = 'completed' GROUP BY 1;`, `ALTER TABLE daily_orders RENAME TO daily_orders_old;`, `ALTER TABLE daily_orders_new RENAME TO daily_orders;`],
          explain: `Do the slow work (building the new table) under a name nobody reads, and touch the real name only with the instant work (renaming). Because it is one transaction, other sessions see either the state before the swap or the state after it. If something goes wrong, you can restore at once by renaming _old back.`,
        },
      },
      paper: { task: `1. Draw four boxes for the quarterly partitions (q1 to q4). For each condition below, shade the partitions that are **read**.

| WHERE condition | Partitions read |
|---|---|
| event_time >= '2025-05-10' AND event_time < '2025-05-11' | |
| event_time >= '2025-06-15' AND event_time < '2025-07-15' | |
| extract(month FROM event_time) = 5 | |
| user_id = 42 | |
| event_time < '2025-04-01' | |

2. From memory, draw a table that compares VIEW and MATERIALIZED VIEW on three points (what it stores / query speed / freshness).

3. Write the three statements of "build new, then rename" inside BEGIN … COMMIT. Then write two advantages over the DELETE-then-INSERT approach.` },
    },
  },
};
