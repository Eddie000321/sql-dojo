export default {
  lessons: {
    'p05-join-algorithms': {
      read: `
### There are three ways to run a join
In SQL you only write [[JOIN]]. The planner estimates the cost and chooses how to find the matching rows.

**Nested Loop** — for each outer row, look for matches in the inner table.
~~~
for r in outer:
    for s in inner where s.key = r.key:     ← found directly if the inner side has an index
        emit (r, s)
~~~
- Cost: number of outer rows × one inner lookup. Without an index on the inner side, it is N × M.
- Good when: **the outer side is very small** and the inner side has an index. It is also the only method that can join on a non-equality condition ([[<]], [[BETWEEN]]).

**Hash Join** — build a hash table from the smaller side (build), then scan the larger side and look up matches (probe).
~~~
build:  for s in smaller:  table[hash(s.key)].add(s)
probe:  for r in larger:   for s in table[hash(r.key)]:  emit (r, s)
~~~
- Cost: N + M (each table is read once). It works for **equality joins only**.
- Good when: both tables are large and most rows take part in the join. It is the default choice for analytic queries.
- Weakness: if the hash table is larger than [[work_mem]], it is split into several batches and uses disk.

**Merge Join** — sort both sides by the join key, then walk through them together like a zipper.
~~~
prepare both sides in key order (sort them, or let an index provide the order)
advance two pointers, forward only, and emit rows whose keys match
~~~
- Cost: sort (N log N + M log M) + merge (N + M). If the inputs are already sorted, only the merge.
- Good when: both sides are already sorted by an index, or when the result is needed in that order.

| | Nested Loop | Hash Join | Merge Join |
|---|---|---|---|
| Join condition | Anything | Equality only | Equality (sortable key) |
| What it needs | Inner index | Memory | Sorted input |
| Time to first row | Fast | After the build finishes | After the sort finishes |
| Best for | Looking up a few rows (OLTP) | Large joins (analytics) | Large data that is already sorted |

### Experimenting against the planner
A setting like [[SET enable_hashjoin = off]] gives that method a very high cost, so the planner **avoids** it. It is not a production tuning tool. It is an experiment to answer "why did the planner choose that?" Always [[RESET]] it when you are done.

> A common pattern in slow queries: the planner **estimates** 1 outer row and chooses a Nested Loop, but the real number is 100,000. The inner side then runs 100,000 times. If you see a node with a large loops value in the plan, suspect an estimation error.
`,
      steps: [
        { say: `Join all orders with all order items. Check which method the planner chose, and the Buckets, Batches and Memory Usage shown on the Hash node. Which table was used to build the hash table?`, note: `Both tables are large and fully joined, so you get a Hash Join. The table under the Hash node (the smaller one) is the build side.` },
        { say: `If you forbid the hash join, the planner picks the next best option. Predict before you run it: what will it be? Also check whether there is a Sort node.`, note: `You get a Merge Join. The primary key index on both tables returns rows sorted by order_id, so no separate sort is needed.` },
        { say: `If you also turn off Merge Join, only Nested Loop is left. Find the loops value on the inner node.`, note: `The loops value of the inner index scan equals the number of outer rows. It means the index was searched once for every order. Compare the Execution Time of the three plans. At this size the difference may be small, but as the row count grows, the cost of "outer rows × lookup" grows fastest.` },
        { say: `Reset the settings, then join just one order this time. See whether the method the planner picks on its own changes.`, note: `When the outer side has 1 row, Nested Loop is the cheapest. There is no reason to build a hash table. The best algorithm for the same join depends on the row count.` },
        { say: `Reduce work_mem to a very small value and run the first join again. Look at Batches on the Hash node and the temp entries on the Buffers line.`, note: `If Batches is 2 or more, the hash table did not fit in memory. It was split into pieces and went through temporary files.` },
        { say: `Sorting has the same limit. Compare how Sort Method changes between the default work_mem and a generous work_mem. At the end, reset the setting.`, note: `Sort Method changes from external merge (disk) to quicksort (memory). work_mem is the memory each sort or hash operation may use. If you set it too high, you can run out of memory when many connections are active.` },
      ],
      problems: {
        'p05-p1': {
          prompt: `Create a situation where the planner **chooses Nested Loop on its own**. Write a query that joins the order information (orders) and the order items (order_items) for the single order 4321. Run it with **EXPLAIN (COSTS OFF)**. Do not change any setting.`,
          hints: [`FROM orders o JOIN order_items i ON i.order_id = o.order_id`, `WHERE o.order_id = 4321`, `If the outer side has 1 row and the inner side has an index (the primary key of order_items starts with order_id), Nested Loop is chosen.`],
          explain: `The query finds one order by its primary key (1 row). Then it searches the primary key index of order_items once with that order_id. It reads only a few pages, which is much cheaper than building a hash table. Most OLTP queries look like this.`,
          expectMessage: `Join orders and order_items on order_id, and add the condition WHERE o.order_id = 4321. Put EXPLAIN (COSTS OFF) at the start.`,
        },
        'p05-p2': {
          prompt: `If you join the same two tables **fully**, the planner chooses Hash Join. Turn off hash join only inside this transaction ([[SET LOCAL enable_hashjoin = off]]). Then print the plan of the full join of orders and order_items (on order_id) with **EXPLAIN (COSTS OFF)**. A Merge Join must appear.`,
          hints: [`Run two statements joined by a semicolon.`, `SET LOCAL goes back to the original value automatically when the current transaction ends.`, `SET LOCAL enable_hashjoin = off; EXPLAIN (COSTS OFF) SELECT … FROM orders o JOIN order_items i ON i.order_id = o.order_id;`],
          explain: `The primary key indexes of both tables are already in order_id order, so they can be merged without sorting. That makes Merge Join the next cheapest method after hash join. SET LOCAL is valid only inside the transaction, so you cannot forget to undo it after the experiment.`,
          expectMessage: `Run SET LOCAL enable_hashjoin = off; as the first statement. Then run the full join without WHERE using EXPLAIN (COSTS OFF).`,
        },
        'p05-p3': {
          prompt: `See what a hash join does when memory is short. Run [[SET LOCAL work_mem = '64kB']]. Then run the full join of orders and order_items with **EXPLAIN ANALYZE**. Batches on the Hash node must be 2 or more.`,
          hints: [`Two statements: SET LOCAL … and then EXPLAIN ANALYZE SELECT …`, `Batches is runtime information, so it only appears with ANALYZE.`],
          explain: `If the hash table does not fit in work_mem, PostgreSQL splits both inputs into several batches by hash value and writes them to temporary files. Then it loads one batch at a time into memory and joins it (the partitioned hash join in CMU L12). The result is the same, but it is slower because of the disk traffic.`,
          expectMessage: `Run SET LOCAL work_mem = '64kB'; first. Then run the full join with EXPLAIN ANALYZE. Batches is shown only when the query actually runs (ANALYZE).`,
        },
      },
      paper: { task: `Join two small tables by hand with the three algorithms.

| R.cid |
|---|
| 3 |
| 1 |
| 4 |
| 1 |
| 5 |

| S.cid | S.name |
|---|---|
| 1 | Ann |
| 3 | Bob |
| 6 | Cy |

1. **Hash Join**: Which side should you build the hash table from? Why? Use the hash function h(k) = k mod 2. Draw buckets 0 and 1 and put the rows of that table in them. Then probe with the rows of the other side from the top, one by one, and write the pairs that are output.
2. **Merge Join**: Sort R and S by cid and write them side by side. Draw arrows to show the order in which the two pointers move. When R has 1 twice, what happens to the pointer on the S side?
3. **Nested Loop**: If S has no index, how many comparisons happen in total?
4. The three methods must give the same result. How many rows is that?` },
    },
    'p06-statistics': {
      read: `
### The planner does not look at the data. It looks at statistics.
The planner cannot count a table every time it makes a plan. Instead it uses **statistics**, which [[ANALYZE]] builds in advance from a sample. It uses them to estimate "how many rows will this condition match?" The [[rows=]] value in a plan is that estimate.

| Where | What |
|---|---|
| [[pg_class.reltuples]], [[relpages]] | Number of rows and pages in the table |
| [[pg_stats.null_frac]] | Fraction of NULLs |
| [[pg_stats.n_distinct]] | Number of distinct values (if negative, a fraction of the row count: −1 means all values are different) |
| [[pg_stats.most_common_vals]], [[most_common_freqs]] | The most common values and the fraction of each (MCV) |
| [[pg_stats.histogram_bounds]] | Boundaries of buckets that hold an equal number of the remaining rows |
| [[pg_stats.correlation]] | How closely the physical storage order matches the value order |

### How an estimate is calculated
- [[col = common value]] → row count × the MCV fraction of that value
- [[col = rare value]] → row count × (1 − sum of MCV fractions) ÷ (number of remaining distinct values)
- [[col > X]] → the fraction of the histogram that lies above X
- [[A AND B]] → selectivity of A × selectivity of B — **it assumes the two conditions are independent**

### Three reasons an estimate goes wrong
1. **Stale statistics** — Right after a bulk load or delete, ANALYZE has not run yet.
2. **Correlated columns** — One condition almost implies the other, but the planner treats them as independent and multiplies, so it estimates **too few** rows. Use [[CREATE STATISTICS]] to build statistics for the combination of columns.
3. **Expressions** — A condition that wraps a column in a function has no statistics, so the planner guesses with a fixed default.

### Why it matters
If the row estimate is off by 10x or 100x, the planner picks the wrong join method and join order. The classic accident is "it chose Nested Loop thinking there was 1 row, but there were 100,000". **The first step in diagnosing a slow query is to put the estimated rows and the actual rows side by side in EXPLAIN ANALYZE.**

> In production, autovacuum runs ANALYZE automatically when about 10% of a table has changed (the default setting). Right after a bulk load, do not wait. Run [[ANALYZE table_name]] yourself.
`,
      steps: [
        { say: `Look directly at what the planner knows about orders. Read the common values and their fractions for the status column, and the NULL fraction of coupon_code.` },
        { say: `The estimate is built from these statistics. Compare rows= in the plan with the real count. Estimate = total rows × the fraction of 'pending'.`, note: `With one condition and fresh statistics, the estimate is almost exact.` },
        { say: `What if there are two conditions? In this data, pending orders are concentrated at the end of December. Predict before you run it: will the planner's estimate (rows=) be larger or smaller than the actual rows?`, note: `The estimate is much smaller than the actual count. The planner assumes the two conditions are independent and multiplies "fraction of pending × fraction after December 20". In reality, almost every pending order falls in that period. This is the underestimate caused by correlated conditions.` },
        { say: `A stale statistics experiment. A table that was just bulk loaded has no statistics. Compare the estimate before and after ANALYZE. The values of k are evenly spread from 0 to 9, so k = 3 is exactly 2,000 rows.`, note: `When there are no statistics, the planner guesses with a fixed default fraction. After ANALYZE, the estimate matches reality.` },
        { say: `Here is how to fix correlated columns. country and city are strongly tied together (if it is Seoul, it is always KR). Compare the estimate before and after you create extended statistics.`, note: `Extended statistics record the dependency "once the city is known, the country is known too". After that, the planner does not blindly multiply the two fractions, and the estimate matches reality.` },
        { say: `Clean up the exercise. Drop the table and the extended statistics, and collect the statistics again to restore the original state.` },
      ],
      problems: {
        'p06-p1': {
          prompt: `Look up the statistics the planner holds. From pg_stats, get the number of distinct values (n_distinct) and the NULL fraction (null_frac) **for each column** of the orders table. Order by column name.`,
          hints: [`Columns of the pg_stats view: schemaname, tablename, attname, n_distinct, null_frac, …`, `WHERE schemaname = 'public' AND tablename = 'orders'`, `ORDER BY attname`],
          explain: `A positive n_distinct is the number of distinct values itself (status, channel). A negative n_distinct is a fraction of the row count. −1 means every value is different, which you see on a primary key. Also notice that the null_frac of coupon_code is large.`,
        },
        'p06-p2': {
          prompt: `Verify the statistics yourself. From orders, calculate the **actual fraction per status** (frac, rounded to 4 decimal places). Order by fraction, largest first. Compare the result with most_common_freqs in pg_stats.`,
          hints: [`GROUP BY status`, `The total count is (SELECT count(*) FROM orders)`, `round(count(*)::numeric / (total), 4)`],
          explain: `If you multiply these fractions by the total row count, you get the planner's estimated rows. The table is small, so ANALYZE read every row, and the statistics almost match the real values. On a large table the statistics come from a sample, so small differences appear.`,
        },
        'p06-p3': {
          prompt: `Setup: there is a table stale_demo that was just bulk loaded (20,000 rows; column k holds the values 0 to 9 evenly). It has no statistics yet. **Collect statistics first**, then run [[EXPLAIN SELECT * FROM stale_demo WHERE k = 3]] so that the estimated row count matches the actual count (2,000 rows).`,
          hints: [`The command that collects statistics is ANALYZE table_name;`, `Two statements: ANALYZE stale_demo; and then EXPLAIN SELECT …`, `If you run only EXPLAIN first, without ANALYZE, you can see how far off the estimate is.`],
          explain: `Without statistics, the planner guesses with a fixed fraction for "an equality condition matches about this much". Running ANALYZE right after a bulk load (INSERT … SELECT, COPY, CREATE TABLE AS) is a basic habit of data engineers and DBAs.`,
          expectMessage: `The estimated rows are not near 2,000 yet. Run ANALYZE stale_demo; before the EXPLAIN.`,
        },
      },
      paper: { task: `Table t has 10,000 rows. Its statistics are shown below. Calculate the planner's estimated row count by hand.

~~~
status:  most_common_vals = {done, open}   most_common_freqs = {0.70, 0.20}   n_distinct = 12   null_frac = 0
city:    most_common_vals = {Seoul}        most_common_freqs = {0.25}
~~~

1. WHERE status = 'done'
2. WHERE status = 'open'
3. WHERE status = 'archived' (a value that is not in the MCV list)
4. WHERE status = 'done' AND city = 'Seoul'
5. Suppose half of the done rows are actually Seoul. What is the actual row count for question 4? By what factor does it differ from the estimate? What is the name of the cause of this error?` },
    },
    'p07-tuning-rewrites': {
      read: `
### Tuning is measurement, not guessing
1. **Measure** — Record the current plan and numbers with [[EXPLAIN (ANALYZE, BUFFERS)]]. If you do not know which query is slow, start with the queries that have the largest total execution time in [[pg_stat_statements]].
2. **Find the bottleneck** — A node where time is concentrated, a node where the estimate and the actual rows differ, or a node that reads a lot and throws most of it away.
3. **Form one hypothesis** — The index is missing / the condition is not sargable / the statistics are stale / the query fetches more than it needs.
4. **Change only one thing** — Add an index or rewrite the query.
5. **Measure again** — Compare before and after with the same EXPLAIN. If it did not improve, roll it back.

### Common rewrites
| Problem | Rewrite |
|---|---|
| A column is wrapped in a function or an operation | Move the calculation to the constant side (sargable) |
| OR across different columns or tables | Join one query per condition with [[UNION ALL]] (exclude overlapping rows with a condition) |
| DISTINCT after a JOIN to remove duplicates | [[EXISTS]] (semi-join) |
| NOT IN on a column that can be NULL | [[NOT EXISTS]] (anti-join) |
| A deep [[OFFSET]] page | Keyset pagination |
| [[SELECT *]] | Only the columns you need — less data is sent and an index-only scan becomes possible |
| A query per row inside a loop (N+1) | A single JOIN |

### OFFSET means "read and throw away"
[[LIMIT 20 OFFSET 80000]] reads 80,020 rows and throws away 80,000. The deeper the page, the slower it gets. **Keyset pagination** uses "start after the last key I saw" as a condition, so it jumps straight to that position in the index.

~~~sql
-- next page: if the last event_id you saw was 60000
SELECT … FROM events WHERE event_id > 60000 ORDER BY event_id LIMIT 20;

-- if the sort key is not unique, append a unique column and use a "row comparison"
WHERE (event_time, event_id) < (last_time, last_id)
ORDER BY event_time DESC, event_id DESC LIMIT 20;
~~~

### The N+1 problem
Suppose an application fetches a list once, then sends one more query for each item. That is N+1 round trips. Each query is fast, but together they are slow. A database is fastest when it works on **sets**. Replace the loop with a single JOIN.

> A favorite interview question: "A production query suddenly became slow. How would you approach it?" — Just describe the five steps above in order.
`,
      steps: [
        { say: `Measure an OFFSET query on a deep page. Look at the actual rows of the scan node under Limit. How many rows did it read to return 20 rows?` },
        { say: `Fetch the same page with the keyset method. Compare the actual rows, Buffers and Execution Time of the scan node with the previous query.`, note: `It goes straight down the index to the position after 80000, reads only 20 rows, and stops. The cost is the same for any page number.` },
        { say: `IN and EXISTS often produce the same plan. Compare the names of the join nodes in the two plans.`, note: `Both are a Semi Join. The optimizer rewrites them into the same thing, so there is no performance reason to insist on one. Use the one that shows your intent better.` },
        { say: `NOT IN is different. Compare the plan of NOT IN on a column that may contain NULL (referred_by) with the plan of NOT EXISTS.`, note: `The NOT IN side stays as a Filter that uses a SubPlan instead of a join, and the NOT EXISTS side becomes an Anti Join. NULL makes the meaning of the two queries different, so the optimizer cannot turn one into the other. Even the results differ (0 for the NOT IN side).` },
        { say: `Go through the tuning process once. Measure a query that is slow even though an index exists, fix the cause (a column wrapped in a function), and measure again.`, note: `The first plan is a Seq Scan with a large Rows Removed by Filter. The fixed query reads only the June range from the index. The only thing that changed is the shape of the condition.` },
        { say: `Look at the cost of SELECT *. Under the same condition, compare the node type and width when you fetch all columns and when you fetch only the columns you need. Then clean up the exercise index.`, note: `If the needed columns are all in the index, an Index Only Scan is possible. The width (row size) also shrinks, so less data is sent over the network.` },
      ],
      problems: {
        'p07-p1': {
          prompt: `An event feed shows 20 rows per page in **newest-first** order (event_id descending). The event_id of the last row the user saw is 60000. Fetch the next 20 rows **without OFFSET**.`,
          hints: [`Put "after the last key seen" in the WHERE condition.`, `The order is descending, so the next page is event_id < 60000.`, `ORDER BY event_id DESC LIMIT 20`],
          explain: `The query goes down the primary key index to the position just before 60000 and reads only 20 rows backward. When the sort key is not unique, use a row comparison with a unique column added, such as (event_time, event_id) < (last_time, last_id).`,
        },
        'p07-p2': {
          prompt: `An application fetches the list of German (DE) customers. Then it sends a separate query **for each customer** to ask for the "latest order time" (N+1). Replace this with **one query**. Customers with no orders must still appear, with last_order_ts as NULL. Order by customer_id.`,
          hints: [`Put customers on the left and LEFT JOIN orders.`, `GROUP BY c.customer_id, c.name, then max(o.order_ts)`, `Put the customer condition country = 'DE' in WHERE (it is a condition on the left table).`],
          explain: `Dozens of queries become one join. The network round trips drop to one, and the database processes everything at once with a set operation such as a hash join. An INNER JOIN would drop customers with no orders, so it must be a LEFT JOIN.`,
        },
        'p07-p3': {
          prompt: `Setup: an index exists on orders (order_ts). The "last 7 days of orders" query below applies an operation to the column, so it cannot use that index. Keep the column as it is and move the calculation to the constant side. Then run the rewritten query with **EXPLAIN (COSTS OFF)** in front.

[[SELECT order_id FROM orders WHERE order_ts + interval '7 days' > timestamp '2025-12-30']]`,
          hints: [`If you subtract 7 days from both sides, only order_ts remains on the left.`, `WHERE order_ts > timestamp '2025-12-30' - interval '7 days'`, `The planner computes constant expressions in advance, so the plan shows the calculated date.`],
          explain: `The original query has to compute order_ts + 7 days for every row before it can compare. So it cannot use the sort order of the index. In the fixed query, the calculation on the constant side is done once at planning time, and the index is read only from that time onward.`,
          expectMessage: `Leave order_ts as it is and change the right side to timestamp '2025-12-30' - interval '7 days'. Put EXPLAIN (COSTS OFF) at the start.`,
        },
      },
      paper: { task: `1. Write the five tuning steps from memory, with the paper covered (Measure → … → Measure again).

2. Rewrite the query below in the keyset way. The last row seen is (order_ts = T, order_id = K).

~~~sql
SELECT order_id, order_ts FROM orders
ORDER BY order_ts DESC, order_id DESC
LIMIT 20 OFFSET 4000;
~~~

3. Rewrite the OR query below as two UNION ALL branches. What must you add to the second branch so that a row that satisfies both conditions does not appear twice?

~~~sql
SELECT order_id FROM orders WHERE customer_id = 7 OR coupon_code = 'VIP20';
~~~

4. In one sentence, describe how to turn code that queries "the order count of each of 100 customers" one customer at a time (N+1) into a single query.` },
    },
  },
};
