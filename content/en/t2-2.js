export default {
  lessons: {
    'e05-upsert-idempotent': {
      read: `
### Idempotency: running it many times gives the same result
A pipeline will always be run again. It may crash halfway. A retry policy may restart it. You may rerun a past period to fill a gap (a backfill). If a rerun **doubles the rows or adds the totals twice**, nobody can trust the pipeline.

> There is always one design question: **"What happens if I run this job one more time right now?"**

### Four patterns for idempotent loads
| Pattern | How | Used for |
|---|---|---|
| Upsert | [[INSERT … ON CONFLICT (key) DO UPDATE]] | Row-level loads where a key exists |
| MERGE | [[MERGE INTO t USING s ON … WHEN MATCHED …]] | Update, insert and delete in one statement |
| Partition replace | In one transaction, DELETE that date, then INSERT | Batches loaded per partition |
| Full replace | Build a new table, then rename it | Small tables |

### ON CONFLICT
~~~sql
INSERT INTO target (id, val)
SELECT id, val FROM source
ON CONFLICT (id) DO UPDATE
SET val = EXCLUDED.val;       -- EXCLUDED = the new row that hit the conflict
~~~
- The conflict column needs a **UNIQUE constraint (or a PK)**.
- [[DO NOTHING]] leaves the existing row as it is (the first row wins).
- **An accumulating update is not idempotent**, for example [[SET n = target.n + EXCLUDED.n]]. If you run it again, it adds again. Always design the update as "overwrite with the final value".

### Pitfall: duplicate keys inside one batch
If the same key appears twice in the input, [[ON CONFLICT DO UPDATE]] raises an error ("cannot affect row a second time"). Before the load, keep **only one row per key**.

~~~sql
SELECT DISTINCT ON (key) key, val, loaded_at   -- only the first row per key
FROM source
ORDER BY key, loaded_at DESC;                  -- "first row" = the most recent one
~~~

### MERGE (standard SQL, PostgreSQL 15+)
MERGE lets you split the work into UPDATE, DELETE and INSERT by condition, so it is very expressive. But when several sessions insert the same key at the same time, ON CONFLICT is safer. It decides atomically through a unique index.
`,
      steps: [
        { say: `Create the target table and do the first load (products 1 to 5).` },
        { say: `The next batch brings products 1 to 8. What happens with a plain INSERT? Predict it before you run it.`, note: `The PK stopped the duplicates. Without a PK, you would silently get 13 rows, and that is worse.` },
        { say: `Switch to an upsert. You can run this statement any number of times with the same result. Run it twice and check that the row count and the sum stay the same.` },
        { say: `Pitfall: what happens if the same key appears twice in one batch?`, note: `"cannot affect row a second time". The database cannot decide which value should win. It is your job to keep one row per key before the load.` },
        { say: `Do the same thing with MERGE. This version adds a condition so it runs UPDATE only when the values really differ.` },
      ],
      problems: {
        'e05-p1': {
          prompt: `The per-customer summary table **customer_stats** (customer_id PK, orders, last_order_ts) only includes orders up to June 2025. Write **one** statement that refreshes this table from **all of orders**.

- Existing customers: update their values. Missing customers: add them.
- Running the same statement again must not change the result (idempotent).`,
          hints: [`INSERT INTO customer_stats (…) SELECT customer_id, count(*), max(order_ts) FROM orders GROUP BY customer_id`, `ON CONFLICT (customer_id) DO UPDATE SET …`, `SET orders = EXCLUDED.orders. Overwrite with the final value. Do not add to the old one.`],
          explain: `The statement recomputes the final values from the whole source and overwrites the old ones. So you can run it any number of times with the same result. If you wrote "old value + new value", the order count would grow on every rerun.`,
        },
        'e05-p2': {
          prompt: `Apply today's feed **stock_feed** to the inventory table **inventory** (product_id PK, stock) with **one MERGE** statement.

- Product is in the feed and in inventory: set stock to the feed value.
- But if the feed stock is **0**, **delete** that product from inventory.
- Product is only in the feed: insert it.
- Products not in the feed stay as they are.`,
          hints: [`MERGE INTO inventory t USING stock_feed s ON t.product_id = s.product_id`, `Only the first matching WHEN clause runs, from the top. Put the more specific condition (stock = 0 → DELETE) first.`, `WHEN NOT MATCHED THEN INSERT (product_id, stock) VALUES (s.product_id, s.stock)`],
          explain: `MERGE branches on one question: "does each source row have a match in the target?" The order of the WHEN clauses is their priority. Trace this statement in your head and check that a second run gives the same result.`,
        },
        'e05-p3': {
          prompt: `Upsert **raw_orders_feed** into the target table **orders_clean** (order_ref PK, customer_email, loaded_at).

- Clean the data: order_ref is trimmed and upper-cased. customer_email is trimmed and lower-cased.
- Skip rows where order_ref is NULL.
- The feed contains the same order several times. The row with the **latest loaded_at** wins (on a tie, the larger raw_id wins).`,
          hints: [`If the same key appears twice in one batch, ON CONFLICT DO UPDATE fails. First keep only one row per key.`, `SELECT DISTINCT ON (upper(trim(order_ref))) … ORDER BY upper(trim(order_ref)), loaded_at DESC, raw_id DESC. This keeps only the first row per key in the sort order.`, `Use that SELECT as the input of INSERT … ON CONFLICT (order_ref) DO UPDATE SET …`],
          explain: `This is the basic shape of a real load: clean, remove duplicates inside the batch (latest first), then upsert. Instead of DISTINCT ON, you can do the same with row_number() OVER (PARTITION BY key ORDER BY loaded_at DESC) = 1.`,
        },
      },
      paper: { task: `Target T and source S are shown below. The key is id.

| T.id | T.val |
|---|---|
| 1 | a |
| 2 | b |

| S.id | S.val |
|---|---|
| 2 | B |
| 3 | c |

1. Write T after each of these statements runs.
   - (A) INSERT … SELECT * FROM S ON CONFLICT (id) DO NOTHING
   - (B) INSERT … SELECT * FROM S ON CONFLICT (id) DO UPDATE SET val = EXCLUDED.val
   - (C) Run (B) one more time.
2. Suppose val is a number and the update was SET val = T.val + EXCLUDED.val. What happens in (C)? Explain in one sentence why this is not idempotent.
3. Cover the paper and write the skeleton of an upsert from memory: INSERT INTO … SELECT … ON CONFLICT (…) DO UPDATE SET … = EXCLUDED.…` },
    },
    'e06-incremental-load': {
      read: `
### Full refresh vs incremental
| | Full refresh | Incremental |
|---|---|---|
| Method | Rebuild everything every time | Load only what changed since last time |
| Strength | Simple and always correct | Fast and cheap |
| Weakness | Too slow once the data grows | Can **miss rows** |

For a small table, a full refresh is the right answer. Use incremental loads only when you must.

### The high-water mark
Record "how far we have loaded" in a **control table**.

~~~sql
-- ① above the last watermark, up to the upper bound of this run
INSERT INTO target
SELECT … FROM source s, etl_watermark w
WHERE w.pipeline = 'orders_dw'
  AND s.ts >  w.last_ts
  AND s.ts <= :upper_bound
ON CONFLICT (id) DO UPDATE SET …;

-- ② advance the watermark
UPDATE etl_watermark SET last_ts = :upper_bound WHERE pipeline = 'orders_dw';
~~~

Three rules:
1. Put ① and ② in **one transaction**. The load and the watermark must never get out of sync. A load without a watermark move, or the reverse, is a bug.
2. Make the boundary **inclusive on one side only** ([[>]] and [[<=]]). If both sides are inclusive, you get duplicates. If both sides are exclusive, you get gaps.
3. Set the upper bound to a **fixed value**, not "now". Rows that arrive during the run must not move the boundary.

### Late-arriving data
Say an order from June 15 only reaches the source in August because of a system outage. The watermark has already passed the end of July, so the row is **missed forever**.

There are two ways to handle it:
- **Lookback window.** On every run, reread from N days before the watermark and upsert. It is simple, but it misses rows that arrive more than N days late.
- **Ingestion time.** Base the watermark on the time recorded in the source (ingestion time, updated_at), not on the event time.

> An incremental load **cannot see deletes.** A row deleted in the source does not show up as a new "changed row". That is why you need a soft delete column or CDC.

> So an incremental pipeline should also have a periodic full refresh (or a reconciliation check).
`,
      steps: [
        { say: `Create the warehouse table and the watermark control table. Then do the first load up to the end of June.` },
        { say: `Run the July increment. The load and the watermark move go in one transaction. Check that the boundaries are > and <=.` },
        { say: `Now simulate late-arriving data. An order from June 15 only reaches the source now. Then run the August increment. Predict before you run it: will this order reach the warehouse?`, note: `The answer is 0. Its event time is before the watermark, so the condition never matches it. It is dropped silently, with no error and no warning. This is the most dangerous kind of bug in incremental loads.` },
        { say: `Fix it with a lookback window. Read again from 60 days before the watermark. Because the load is an upsert, existing rows are only overwritten and never duplicated.`, note: `A lookback only works when you have an idempotent upsert. That is why the previous lesson is a prerequisite for this one.` },
      ],
      problems: {
        'e06-p1': {
          prompt: `**orders_dw** holds the orders up to the watermark (the 'orders_dw' row in **etl_watermark**). Write one incremental run.

1. Load the orders **after** the watermark and **up to and including** '2025-09-30 23:59:59' into orders_dw.
2. Move the watermark forward to '2025-09-30 23:59:59'.

(The grader runs both statements in one transaction.)`,
          hints: [`Join orders to etl_watermark to read the lower bound: JOIN etl_watermark w ON w.pipeline = 'orders_dw'`, `WHERE o.order_ts > w.last_ts AND o.order_ts <= '2025-09-30 23:59:59'`, `The second statement: UPDATE etl_watermark SET last_ts = … WHERE pipeline = …`],
          explain: `The lower bound is read from the control table, not hard-coded. So next month you can run the same code and change only the upper bound. If you forget to move the watermark, the next run rereads the same range.`,
        },
        'e06-p2': {
          prompt: `**orders_dw** is loaded up to the end of August, but it has two problems.

- Some orders from late August were 'pending' when they were loaded. Their status has since changed in the source.
- Some orders from early August **arrived late** in the source, so they are missing from the warehouse.

Write the September incremental run. Use a **45-day lookback** so that it also fixes these two problems. The upper bound is '2025-09-30 23:59:59'. After the run, move the watermark to that value too.`,
          hints: [`Move the lower bound back: o.order_ts > w.last_ts - interval '45 days'`, `The rows in the reread range are already in the target. You need ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status`, `Do not forget the watermark UPDATE.`],
          explain: `Lookback plus upsert treats the last N days as "not final yet" and overwrites them on every run. You can use stale_rows and missing_rows from the check query as operational monitoring metrics as they are.`,
        },
      },
      paper: { task: `1. Draw a time axis from left to right. Mark the last watermark W, the upper bound U of this run, and the load range between them.
2. Draw a dot for a row whose event time is before W but which has just arrived. Use an arrow to explain why it is missed.
3. On the same drawing, add a 30-day lookback window. Mark one row that this window rescues and one row that it does not.
4. Write what happens for each of the four boundary combinations.

| Lower bound | Upper bound | Result over consecutive runs |
|---|---|---|
| > W | <= U | |
| >= W | <= U | |
| > W | < U | |
| >= W | < U | |

5. Cover the paper and write the two statements ("load + watermark move") inside BEGIN … COMMIT from memory. If the two statements ran in different transactions, what accident could happen? Write one line for each.` },
    },
    'e07-scd2': {
      read: `
### The problem: dimensions change slowly
A customer moved from Seoul to Busan. If you just overwrite city in the customer dimension, **even last year's orders from Seoul** are counted as Busan sales. The numbers in old reports change.

| Type | Method | History |
|---|---|---|
| Type 1 | Overwrite | None (use it when you do not need history, for example to fix a typo) |
| **Type 2** | **Add a new row and close the old row** | Everything is kept |
| Type 3 | Keep one "previous value" column | Only the last change |

### The shape of a Type 2 table
~~~
customer_sk | customer_id | city  | valid_from | valid_to   | is_current
1           | 101         | Seoul | 2024-01-10 | 2025-03-01 | false
2           | 101         | Busan | 2025-03-01 | 9999-12-31 | true
~~~
- **customer_sk** is a surrogate key. One customer now has several versions (rows), so the source key (customer_id) is no longer unique.
- **valid_from / valid_to** is the **half-open interval** [from, to) in which this version is valid. The current version has a far-future valid_to.
- **is_current** marks the current version (for convenience).

### The apply algorithm (two statements, and the order matters)
1. **Close.** For a customer whose values changed, UPDATE the current row with [[valid_to = change date, is_current = false]].
2. **Insert.** INSERT the new version for every customer that "has no current row". These are the customers you just closed and the brand-new customers.

A customer whose values did **not change** must see nothing happen. Then applying the same change set twice does not add versions (idempotent).

Compare values with [[IS DISTINCT FROM]]. With [[<>]], a change is missed when one side is NULL.

### Point-in-time join
~~~sql
JOIN dim_customer d
  ON d.customer_id = f.customer_id
 AND f.event_date >= d.valid_from
 AND f.event_date <  d.valid_to
~~~
This joins to "the version that was valid when the event happened". If you join on is_current, you get the same result as Type 1.
`,
      steps: [
        { say: `Look at the dimension table and the incoming change set. Predict before you run it: of the 4 rows in the change set, how many are real "changes", how many are new, and how many have no change?` },
        { say: `Change detection: compare the change set with the current version and classify each row. Compare the whole row at once with IS DISTINCT FROM.` },
        { say: `Apply: ① close the current row of each changed customer, and ② insert a new version for each customer that has no current row. Put both in one transaction.`, note: `The NOT EXISTS in ② is the key. Because ① ran first, even the "changed" customers have no current row at this point. Customer 104 has no change, so its current row is still there and it is skipped.` },
        { say: `Check idempotency: run the same two statements once more. Predict before you run it: will the row count grow?` },
        { say: `Point-in-time lookup: where did customer 102 live on June 1, 2025? Where do they live on December 1?` },
      ],
      problems: {
        'e07-p1': {
          prompt: `A new change set has arrived in **stg_customer_changes** (it is different from the one in the walkthrough). Apply it to **dim_customer** as SCD Type 2.

- Customer with changed values: close the current row (valid_to = changed_on, is_current = false) and add a new version.
- New customer: add a new version (valid_from = changed_on).
- Customer with the same values: no change at all.

First query both tables to understand the situation, then write the statements.`,
          hints: [`There are two statements: an UPDATE (close), then an INSERT (insert).`, `UPDATE … FROM stg_customer_changes s WHERE d.customer_id = s.customer_id AND d.is_current AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment)`, `The INSERT handles only "customers with no current row": WHERE NOT EXISTS (SELECT 1 FROM dim_customer d WHERE d.customer_id = s.customer_id AND d.is_current)`],
          explain: `Customer 101 gets a third version. Customer 102 has the same values, so it stays as it is. Customer 104 is closed and gets a new version. Customers 106 and 107 get their first version. Because of the close-then-insert order, one INSERT condition handles both "changed" and "new" customers.`,
        },
        'e07-p2': {
          prompt: `The customer support ticket table **support_tickets** (ticket_id, customer_id, opened_on) is ready. Attach to each ticket the city and segment that were **valid on the day it was opened**. Order by ticket_id.`,
          hints: [`If you join only on customer_id, the rows multiply by the number of versions.`, `Add the interval to the join condition: t.opened_on >= d.valid_from AND t.opened_on < d.valid_to`, `If you join on is_current, you get the values "as of now". That is the same as Type 1.`],
          explain: `Because the intervals are half-open, any date falls into exactly one version. In practice, you run this join once when you load the fact table, look up the surrogate key (customer_sk) and store it in the fact. Then analytics queries only need a simple equality join.`,
        },
        'e07-p3': {
          prompt: `An SCD2 table has a rule: **each customer must have exactly one current row (is_current = true)**. Someone made a mistake and **dim_customer** is now broken. Find the customer_id values that break the rule, with the number of current rows (current_rows). Order by customer_id.`,
          hints: [`There are two kinds of violation of "exactly one": more than one, and none.`, `If you filter with WHERE is_current first, customers with 0 current rows disappear from the result.`, `Compute count(*) FILTER (WHERE is_current) per customer, then HAVING … <> 1`],
          explain: `When you test for something that is missing, filtering with WHERE first makes the test fail. Group all customers first, then count conditionally. That way the 0 case stays visible. This query works as a data test as it is (0 rows means it passes).`,
        },
      },
      paper: { task: `1. Draw the history of customer 101 as bars (versions) on a horizontal time axis. Write the city and [valid_from, valid_to) on each bar. There must be no gap and no overlap between the bars.

2. Apply SCD2 by hand to the current state and the change set below, and write the final table.

| customer_id | city | valid_from | valid_to | is_current |
|---|---|---|---|---|
| 7 | Seoul | 2024-01-01 | 9999-12-31 | true |
| 8 | Tokyo | 2024-03-01 | 9999-12-31 | true |

Change set (changed_on = 2025-06-01): 7 → Busan, 8 → Tokyo, 9 → Berlin

3. Cover the paper and write the two statements (the closing UPDATE and the inserting INSERT) from memory.
4. Explain in two sentences why the result is wrong if you swap the order (INSERT first).` },
    },
    'e08-recursive-cte': {
      read: `
### When you cannot know the number of joins in advance
To get "everyone under the CEO" from an org chart, how many self joins do you need? If you do not know the depth, you cannot write it. A **recursive CTE** repeats "until no new rows appear".

~~~sql
WITH RECURSIVE org AS (
  -- ① anchor: the starting point. Runs once
  SELECT emp_id, name, 1 AS depth
  FROM employees WHERE manager_id IS NULL

  UNION ALL

  -- ② recursive term: adds one level to the result of the previous step (org)
  SELECT e.emp_id, e.name, o.depth + 1
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
)
SELECT * FROM org;
~~~

### How it runs
1. Run the anchor. Put the result in the output and in the **working table**.
2. Run the recursive term. Here [[org]] refers to **only the new rows from the previous step**.
3. If new rows appear, add them to the output, replace the working table, and go back to step 2. **If there are 0 new rows, stop.**

### Common techniques
- **depth** adds +1 at each step. Use it for indentation and for a depth limit.
- **path** accumulates the route taken, as a string or an array. Use it for sorting and for cycle detection.
- Direction: top-down (finding subordinates) and bottom-up (finding managers) differ only in which side of the join condition is which.

### Infinite loops
If the data has a **cycle** (A → B → A), the recursion never ends. Ways to defend against it:
- Do not visit a node that is already in the path array: [[WHERE NOT next_id = ANY(path)]]
- Set a depth limit: [[WHERE depth < 20]]
- Use [[UNION]] (without ALL). An identical row never appears again, so it stops. But if you have a depth or path column, every row is different, so this does not help.

> During development, always add a depth limit first. A recursion that never ends can freeze the practice database.

> A favorite interview question: "Find all subordinates (direct and indirect) under a manager." It is the classic recursive CTE problem.
`,
      steps: [
        { say: `The smallest recursion: 1 to 5. Identify the anchor, UNION ALL, the recursive term and the stop condition (WHERE) by eye. Think about this: what happens if you remove the WHERE? (It never ends, so do not actually remove it and run it.)` },
        { say: `The org chart from top to bottom. Indent with depth and sort with path.` },
        { say: `Reverse the direction, from bottom to top: the reporting line of one employee (number 14). Notice that the two sides of the join condition are swapped.` },
        { say: `A graph with a cycle (1 → 2 → 3 → 1). Block any node that is already in the path array. Without the NOT … = ANY(path) line, it never ends.` },
      ],
      problems: {
        'e08-p1': {
          prompt: `Count the **number of employees at each depth** of the org chart. The CEO is at depth 1. Order by depth.`,
          hints: [`Anchor: employees where manager_id IS NULL, depth = 1`, `Recursive term: employees e JOIN org o ON e.manager_id = o.emp_id, depth + 1`, `Outside the recursive CTE, use GROUP BY depth`],
          explain: `The recursive CTE is the step that "flattens the hierarchy into a plain table". Once it is flat, the rest is an ordinary aggregation.`,
        },
        'e08-p2': {
          prompt: `Count the **total number of subordinates** (direct and indirect) for each manager. Include only people with at least one subordinate. Order by most subordinates first, then by name.`,
          hints: [`The goal is to build every (manager, subordinate) pair. Anchor: the direct relation (manager_id, emp_id)`, `Recursive term: move the manager of each pair up one level to "that manager's manager". Keep the subordinate as it is.`, `When it ends, GROUP BY the manager and attach the name.`],
          explain: `This pattern builds "all ancestor-descendant pairs" (the transitive closure). Once you have it, questions like "everyone under X" or "total payroll of X's organization" are all simple aggregations. A table that stores this result is called a closure table.`,
        },
        'e08-p3': {
          prompt: `Categories form a hierarchy of up to 3 levels (for example Electronics > Audio > Headphones). Lift each product up to its **top-level category (root)** and count the products per root category. Order by most products first, then by name.`,
          hints: [`Anchor: categories where parent_id IS NULL. Each one is its own root: SELECT category_id, name AS root`, `Recursive term: go down to the child categories and pass the root value along unchanged.`, `Join the flattened (category_id, root) table to products and aggregate.`],
          explain: `In e03 you flattened 3 levels with two LEFT JOINs. A recursive CTE runs the same query at any depth. When you build a dimension table, you flatten the hierarchy like this once and store it as columns.`,
        },
      },
      paper: { task: `Trace the execution of a recursive CTE **step by step** by hand on the tree below.

~~~
A
├── B
│   ├── D
│   └── E
│       └── F
└── C
~~~

1. Make a table and write the **rows added in each iteration**. The anchor is iteration 1.

| iteration | New nodes added | depth |
|---|---|---|
| 1 | | |
| 2 | | |
| … | | |

2. At which iteration does it stop? State the stop condition in one sentence.
3. What happens if an edge F → A is added? Write two ways to prevent it.
4. Cover the paper and write the org chart recursive CTE (anchor + UNION ALL + recursive term) from memory.` },
    },
  },
};
