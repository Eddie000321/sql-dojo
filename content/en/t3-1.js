export default {
  track: { id: 't3', title: `Performance & Indexing`, blurb: `Read execution plans, design indexes and fix slow queries. You will test the index, join and optimizer theory from CMU 15-445 in a real PostgreSQL database.`, goal: `Graduation goal: given an EXPLAIN ANALYZE output you have never seen, find the bottleneck node within 2 minutes. For a given query, design a composite index and justify the column order. Explain the B+tree, the three join algorithms and sargable conditions in English, one minute each.` },
  lessons: {
    'p01-explain': {
      read: `
### An execution plan is a "tree of operators"
The optimizer turns a query into a **tree of nodes (operators)**. Each node takes rows from its children, processes them and passes them up to its parent (the iterator model from CMU L13). [[EXPLAIN]] shows this tree with indentation.

~~~
Limit                                      ← top (root): finishes last
  ->  Sort
        ->  Hash Join                      ← joins its two children
              ->  Seq Scan on orders       ← scans and looks each row up in the hash table (probe)
              ->  Hash                     ← builds the hash table first (build)
                    ->  Seq Scan on customers
~~~

How to read it: **start at the most deeply indented node and work outwards.** Data flows from the bottom to the top.

### Anatomy of one line (numbers are examples)
~~~
Seq Scan on events  (cost=0.00..2000.00 rows=270 width=38) (actual time=0.1..8.0 rows=272 loops=1)
~~~

| Field | Meaning |
|---|---|
| cost=A..B | The planner's **estimated** cost. A is the cost before the first row (startup). B is the cost until the last row (total). The unit is not time. It is a relative value where "reading one page sequentially = 1" |
| rows | The **estimated** number of rows this node will return |
| width | The estimated average size of one row, in bytes |
| actual time=A..B | The real time taken, in ms. Shown only with ANALYZE |
| actual rows | The real number of rows returned. If loops is 2 or more, this is the average per loop |
| loops | How many times this node ran. The total is rows × loops |
| Buffers | The number of 8kB pages read. shared hit means the page was in memory. read means it came from disk |

### Three scan nodes
| Node | What it does | Best when |
|---|---|---|
| Seq Scan | Reads the table from start to end | You need many rows, or the table is small |
| Index Scan | Finds locations through the index and visits the table for each row | Very few rows |
| Bitmap Heap Scan | First collects all locations from the index (Bitmap Index Scan), then visits the pages in page order | A medium number of rows, between the two |

### What to look at first
1. **Nodes where estimated rows and actual rows differ a lot.** This is the root of a bad plan (a statistics problem).
2. **A Seq Scan with a large Rows Removed by Filter.** It read many rows and threw most of them away. It is a candidate for an index.
3. **The node where the time goes.** A parent's time includes its children's time, so you must work out each node's "own share".

> EXPLAIN does not run the query. EXPLAIN ANALYZE **really runs it.** If you add it to a DELETE, the rows are really deleted.
`,
      steps: [
        { say: `EXPLAIN does not run the query. It only shows the plan the planner chose and its estimates. Match cost, rows and width to the table in the text.` },
        { say: `ANALYZE runs the query for real and adds the actual values. Predict before you run it: will estimated rows and actual rows be close? How many rows will be thrown away because they fail the condition?`, note: `The database reads the whole table to find a few matching rows and discards most of them (Rows Removed by Filter). Buffers is the number of pages read. Remember these numbers.` },
        { say: `This time you look up one row by primary key. Compare the node name and Buffers with step 2.`, note: `Index Scan walks down the tree and reads only the pages it needs. Buffers drops to a single digit.` },
        { say: `This plan has several nodes. Predict before you run it: which nodes will appear, and in what order are they stacked? After you run it, read the plan aloud, starting from the innermost node.`, note: `Read from the bottom up. It builds a hash table from customers, scans orders and joins, sorts, and returns only 5 rows. The startup cost of Sort is large because it needs all of its input before it can return the first row.` },
        { say: `Create one index and the plan for the step 2 query changes. Watch how the two new nodes work together. (The index itself is covered in the next lesson.)`, note: `Bitmap Index Scan collects the locations of matching rows from the index. Bitmap Heap Scan then reads only those pages, in order. Compare Buffers and Execution Time with step 2.` },
        { say: `EXPLAIN ANALYZE really runs the statement. When you look at the plan of an UPDATE or DELETE, a safe habit is to wrap it in a transaction and ROLLBACK. Check that the balances are unchanged, then clean up the practice index.` },
      ],
      problems: {
        'p01-p1': {
          prompt: `Show **only the plan** (do not run the query) for a primary key lookup of one order. The target is the row in orders where order_id = 1234. You pass when the plan shows an Index Scan using orders_pkey.`,
          hints: [`Put only EXPLAIN in front of the query.`, `SELECT * FROM orders WHERE order_id = 1234`, `If you add ANALYZE, actual values appear and the check fails. This problem wants EXPLAIN without running the query.`],
          explain: `A primary key gets an index automatically, so a single-row lookup becomes an Index Scan. Plain EXPLAIN does not run the query. That makes it safe to look at the plan of a slow or dangerous query.`,
          expectMessage: `Use EXPLAIN without ANALYZE, and filter by the primary key: order_id = 1234. The output must show Index Scan using orders_pkey.`,
        },
        'p01-p2': {
          prompt: `Now run the query for real and compare the estimate with the actual result. Run a query that returns all refunded orders with **EXPLAIN ANALYZE**. The output must show actual values and Rows Removed by Filter.`,
          hints: [`Put EXPLAIN ANALYZE in front of the query.`, `WHERE status = 'refunded'`, `orders.status has no index, so you get a Seq Scan.`],
          explain: `Look at rows (estimate) and actual rows side by side on the Seq Scan line. Also note that rows that passed + Rows Removed by Filter = total rows in the table. The scan read everything and threw most of it away.`,
          expectMessage: `Run EXPLAIN ANALYZE SELECT … FROM orders WHERE status = 'refunded'. The output must contain actual values and Rows Removed by Filter.`,
        },
        'p01-p3': {
          prompt: `Verify the numbers in the plan with plain SQL. For the Seq Scan above, return the **number of rows that passed the filter** (kept) and the **number of rows removed by the filter** (removed) in one row.`,
          hints: [`Rows that passed: status = 'refunded'`, `Rows removed: status <> 'refunded'`, `Use two count(*) FILTER (WHERE …) in one SELECT.`],
          explain: `The actual rows and Rows Removed by Filter in EXPLAIN ANALYZE are not made-up numbers. They are real counts. Add them together and you get the total number of rows the scan read.`,
        },
      },
      paper: { task: `Copy the plan below (the numbers are examples) onto paper and answer. When you finish, run "Check my handwritten answer".

~~~
Limit  (cost=220.00..220.01 rows=5) (actual rows=5 loops=1)
  ->  Sort  (cost=220.00..221.30 rows=500) (actual rows=5 loops=1)
        Sort Key: o.order_ts DESC
        ->  Hash Join  (cost=21.50..213.00 rows=500) (actual rows=500 loops=1)
              Hash Cond: (o.customer_id = c.customer_id)
              ->  Seq Scan on orders o  (rows=500) (actual rows=500 loops=1)
                    Filter: (status = 'refunded')
                    Rows Removed by Filter: 8500
              ->  Hash  (actual rows=600 loops=1)
                    ->  Seq Scan on customers c  (actual rows=600 loops=1)
~~~

1. Next to each node, write a number for the order in which it **finishes** running.
2. Which node read and discarded the most rows, and how many rows did it read in total?
3. Why is the startup cost of Sort (220.00) almost the same as its total cost?
4. Which node would you fix first to make this query fast? Give your reason in one sentence.` },
    },
    'p02-btree-index': {
      read: `
### An index is a "sorted copy plus addresses"
A B+tree index stores the values of the indexed column **in sorted order**. Each value carries the address of the real row (the TID: which page, and which row in that page). It works like the index at the back of a book.

~~~
                     [ 30 | 60 ]                        root
                   /      |      \\
       [10 | 20]      [30 | 40 | 50]      [60 | 70]     leaves: sorted and linked to each other
         |    |         |    |    |         |    |
        TID  TID       TID  TID  TID       TID  TID     → rows in the table (heap)
~~~

- **Balanced**: all leaves are at the same depth. Whatever value you look for, you take the same number of steps from the root to a leaf. That is O(log n).
- **Wide (high fan-out)**: one node is one 8kB page and holds hundreds of keys. So a height of 3 or 4 is enough for hundreds of millions of rows.
- **The leaves are linked**, so for a range condition ([[BETWEEN]], [[>]]) and for [[ORDER BY]], the database finds the starting point and then reads sideways.
- In PostgreSQL, the table (heap) and the index are **separate files**. After the index gives you an address, you read the heap once more.

### When the planner uses an index and when it ignores it
An index scan means "read the index, then visit the heap for each row (scattered reads)". It beats a full read **only when few rows match**. This ratio is called **selectivity**.

| Share of rows that match | Usual choice |
|---|---|
| Very small | Index Scan |
| Medium | Bitmap Heap Scan |
| Large (roughly tens of percent) | Seq Scan. It ignores the index even if one exists |

The boundary is not a fixed number. It is the result of a cost calculation. This is the most common reason for "I created an index but it is not used."

### Indexes are not free
- **Write cost**: every INSERT / UPDATE / DELETE also updates the indexes of that table.
- **Space**: indexes use disk and memory (the buffer pool).
- So do not create one "just in case". Create it by looking at **real queries**.

### The foreign key trap
[[PRIMARY KEY]] and [[UNIQUE]] create an index automatically. **[[FOREIGN KEY]] does not.** Without an index on the FK column, a join from parent to child is slow. Also, every time you delete a parent row, the database scans the whole child table.

> A favorite interview question: "There is an index. Why do I see a Seq Scan?" The answer: too many rows match, the statistics are stale, the column is wrapped in a function, or the table is small.
`,
      steps: [
        { say: `Measure the baseline without an index. Write down the node type, Rows Removed by Filter, Buffers and Execution Time on paper.` },
        { say: `Create a B-tree index and run the same query again. Predict before you run it: by what factor will Buffers shrink?`, note: `The number of pages read and the execution time drop by one or two orders of magnitude. The discarded rows (Rows Removed by Filter) are gone too, because the database went straight to the rows it needed.` },
        { say: `Look at the real shape of an index. level is the number of steps from the root down to a leaf. See how low and wide the primary key tree is for a table with more than 90,000 rows.`, note: `type l is a leaf and r is the root. One root page points to hundreds of leaves. Thanks to this width (fan-out), even if the rows grow 100 times, the height grows by only about one level.` },
        { say: `This is a selectivity experiment. Create an index on event_type and compare the plans for a very common value ('view') and a rare value ('purchase'). Predict before you run it: will both use the index?`, note: `'view' is more than half of the table, so reading everything is cheaper than going through the index. The planner can decide not to use an index even when one exists. The rarer the value, the more the planner leans toward the index.` },
        { say: `Check the cost of indexes. Compare the table size with the total index size. Every write updates all of these indexes together.` },
        { say: `Check the foreign key trap. orders.customer_id is an FK, but it has no index, so you get a Seq Scan. After you check it, clean up the practice index.` },
      ],
      problems: {
        'p02-p1': {
          prompt: `orders.customer_id is a foreign key, but it has no index. Create an index so that the lookup below does not use a Seq Scan. The check uses the execution plan of this query.

[[SELECT * FROM orders WHERE customer_id = 77]]`,
          hints: [`CREATE INDEX index_name ON table (column);`, `CREATE INDEX idx_orders_customer ON orders (customer_id);`, `After CREATE INDEX, run EXPLAIN SELECT … and you can see the plan change yourself.`],
          explain: `One customer's orders are a tiny part of the table, so the condition is highly selective: it matches only a small fraction of the rows. Once the index exists, the planner uses it right away. You should almost always create an index on the FK column of a child table.`,
          expectMessage: `The plan still contains a Seq Scan. Create an index on the customer_id column of orders.`,
        },
        'p02-p2': {
          prompt: `Selectivity decides whether an index is useful. For events, return the **number of rows per event_type** (n) and its **share of all rows** (pct, in %, one decimal place). Order by the number of rows, largest first.`,
          hints: [`GROUP BY event_type`, `Get the total row count with a scalar subquery (SELECT count(*) FROM events)`, `round(100.0 * count(*) / (total), 1)`],
          explain: `For a value with a large share, a Seq Scan wins even if an index exists. For a value with a small share, the index wins. Before you design an index, check the distribution of values like this. That is the right order.`,
        },
        'p02-p3': {
          prompt: `Check the indexes that PostgreSQL created automatically. Query pg_indexes for the indexes that now exist on the three tables customers, orders and order_items. Order by table name, then by index name.`,
          hints: [`The pg_indexes view has the columns schemaname, tablename, indexname and indexdef.`, `WHERE tablename IN ('customers', 'orders', 'order_items')`, `ORDER BY tablename, indexname`],
          explain: `Only the indexes for primary keys (_pkey) and UNIQUE constraints (_key) exist. There is no index on foreign key columns such as orders.customer_id or order_items.product_id. You must create FK indexes yourself.`,
        },
      },
      paper: { task: `Insert keys one by one into an empty B+tree and draw the result. Rule: **a node holds at most 3 keys.** When a fourth key arrives in a leaf, split it into the first 2 and the last 2, and **copy** the first key of the right node up to the parent. When an internal node (including the root) overflows, split it into the first 2 / the middle 1 / the last 1, and **move** the middle key up to the parent (it is not a copy).

1. Insert 5, 15, 25, 35, 45, 55, 65, 75, 85 in this order and draw the tree. Draw a new picture every time a split happens.
2. Connect the leaves with arrows, and color the nodes you visit when you look for "35 or more and 60 or less".
3. What happens when you insert 95 as well? What is the height of the tree?
4. Check with a real index: how many pages does the events table have, and how many pages does its primary key index have? Estimate and write down how many pages you read to find user_id = 42 with a Seq Scan and with an index.` },
    },
    'p03-composite-covering': {
      read: `
### A composite index = a phone book sorted by several columns
[[CREATE INDEX ON events (user_id, event_time)]] sorts by user_id first. Within the same user_id, it sorts by event_time. It is like a phone book sorted by last name, and by first name within the same last name.

~~~
(user_id, event_time)          — example
(41, 03-02 09:10)
(41, 11-20 18:45)
(42, 01-05 08:00)   ┐
(42, 06-11 13:30)   │  user_id = 42 sits together in one block,
(42, 06-27 21:05)   │  and inside it the rows are in time order
(42, 12-01 07:15)   ┘
(43, 02-14 10:00)
~~~

| Query | With this index |
|---|---|
| user_id = 42 | Good. It jumps straight to the start of the block |
| user_id = 42 AND event_time >= June | Best. It reads only the needed range inside the block |
| event_time >= June (no user_id condition) | Bad. The June rows are scattered across the whole index |
| user_id = 42 ORDER BY event_time | Good. It is already sorted, so no Sort is needed |

### Column order rules
1. **Leftmost prefix**: the conditions must start from the first column of the index. Only then can the database narrow the search range.
2. **Equality first, range last**: put the columns with [[=]] conditions first. Put the columns with [[>]], [[<]] or [[BETWEEN]] last. A column after the range column cannot narrow the range any further. It can only filter.
3. To let the index also handle sorting, the [[ORDER BY]] column must come right after the equality columns.

> From PostgreSQL 18, if the leading column has very few distinct values, a **skip scan** can use the index with only a condition on a later column. This is an exception, not a design principle.

### Covering indexes and Index Only Scan
If **all the columns** the query needs are **inside the index**, the database does not need to visit the table (heap). Add columns that you do not search on but need in the result with [[INCLUDE]].

~~~sql
CREATE INDEX ON events (user_id, event_time) INCLUDE (event_type);
~~~

INCLUDE columns are only stored as values in the leaf. They **do not take part in sorting.**

However, PostgreSQL cannot tell from the index alone whether a row is visible to the current transaction (MVCC). So it checks the **visibility map**. It skips the heap visit only when the page is marked "visible to all". [[VACUUM]] mostly fills this map. The closer [[Heap Fetches]] in the plan is to 0, the more truly index-only the scan is.
`,
      steps: [
        { say: `This is the baseline. See how the query that finds one user's June events runs without an index.` },
        { say: `Create the composite index (user_id, event_time) and look again. Check how many conditions go into Index Cond.`, note: `Both the equality condition (user_id) and the range condition (event_time) go into Index Cond. This means the database reads only "the June range of block 42" from the index.` },
        { say: `Check the leftmost prefix rule. The index you just made contains event_time. What happens if you give only the time condition, with no user_id condition? Predict first, then run it.`, note: `Without a condition on the leading column, the database cannot decide where in the tree to start reading. It is like looking up a phone book by first name when you do not know the last name. You usually get a Seq Scan.` },
        { say: `Look at the exception. Create an index (device, event_time), whose leading column has only a few distinct values, and run the same query. Pay attention to the Index Searches number in the output.`, note: `device has very few distinct values, so the planner can choose a skip scan. It walks down the tree once for each device value. If Index Searches is greater than 1, that is the trace. The principle is still the same: it is best to have a condition on the leading column.` },
        { say: `An index can also do the sorting for you. Look for a Sort node in the plan that fetches one user's 5 most recent events.`, note: `There is no Sort. The index is already in (user_id, event_time) order, so the database reads only 5 entries backwards from the end of block 42 and stops (Index Scan Backward).` },
        { say: `This is a covering and visibility map experiment. Run a query whose columns are all in the index, before and after VACUUM, and compare Heap Fetches. When you finish, clean up the practice index.`, note: `Before VACUUM, Index Only Scan may not be chosen. If it is chosen, Heap Fetches can be large. After VACUUM fills the visibility map, the Index Only Scan shows Heap Fetches: 0. This means it never read the table.` },
      ],
      problems: {
        'p03-p1': {
          prompt: `A customer's order list screen uses the query below. Create **one composite index** so that the database reads only 10 rows in index order, with no sort. The column order is what gets checked.

[[SELECT order_id, order_ts, status FROM orders WHERE customer_id = 7 ORDER BY order_ts DESC LIMIT 10]]`,
          hints: [`The equality column comes first, then the ORDER BY column.`, `CREATE INDEX … ON orders (customer_id, order_ts);`, `After CREATE INDEX, run EXPLAIN with the query above and you can see for yourself that the Sort node is gone.`],
          explain: `In the index, the entries with customer_id = 7 sit together in one block, and inside it they are in order_ts order. The database only has to read 10 entries backwards from the end of the block, so no sort is needed. If you reverse the order to (order_ts, customer_id), customer 7's orders are scattered across the whole index.`,
          expectMessage: `You need a composite index with the equality column (customer_id) first and the sort column (order_ts) right after it.`,
        },
        'p03-p2': {
          prompt: `Create an index so that the query below finishes using only the index, without reading the table (**Index Only Scan**). The plan must not have a Sort node either.

[[SELECT user_id, event_time, event_type FROM events WHERE user_id = 42 ORDER BY event_time DESC LIMIT 5]]`,
          hints: [`The key for searching and sorting is (user_id, event_time).`, `Add event_type, which is needed only in the result, with INCLUDE.`, `CREATE INDEX … ON events (user_id, event_time) INCLUDE (event_type);`],
          explain: `The key columns (user_id, event_time) handle searching and sorting. INCLUDE (event_type) stores the value needed in the result in the leaf. Making event_type a third key column also passes. But for a column you do not search on, INCLUDE shows your intent more clearly.`,
          expectMessage: `For an Index Only Scan, every column in the SELECT must be in the index. To avoid a Sort, (user_id, event_time) must be the key of the index.`,
        },
        'p03-p3': {
          prompt: `This query finds the orders of the store channel in a given period. Create a composite index that follows the rule **"equality first, range last"**. The check looks at whether the channel condition comes first in Index Cond of the plan.

[[SELECT order_id FROM orders WHERE channel = 'store' AND order_ts >= '2025-12-01' AND order_ts < '2025-12-08']]`,
          hints: [`Which column has an equality condition, and which has a range condition?`, `CREATE INDEX … ON orders (channel, order_ts);`],
          explain: `With a (channel, order_ts) index, the database reads one continuous range inside the store block: that week only. With (order_ts, channel), it reads the entries of all channels in that week and has to filter out channel. A column after the range column does not shrink the range that is read.`,
          expectMessage: `The index needs the equality column (channel) first and the range column (order_ts) second. Then Index Cond starts with channel.`,
        },
      },
      paper: { task: `You have one index on (a, b, c). Next to each condition, write ◎ (narrows the range to read all the way), △ (narrows it only partly) or ✕ (cannot narrow it), and give the reason in a few words.

| # | Condition | My answer |
|---|---|---|
| 1 | a = 1 | |
| 2 | a = 1 AND b = 2 | |
| 3 | b = 2 | |
| 4 | a = 1 AND c = 3 | |
| 5 | a > 1 AND b = 2 | |
| 6 | a = 1 AND b > 2 AND c = 3 | |
| 7 | a = 1 ORDER BY b | |
| 8 | a = 1 ORDER BY c | |

9. Last one: write the column order of an index for the query WHERE status = ? AND created_at >= ? ORDER BY created_at, and give your reason.` },
    },
    'p04-partial-expression': {
      read: `
### Partial index: index only the rows you need
~~~sql
CREATE INDEX ON orders (order_ts) WHERE status = 'pending';
~~~
Only the rows that match the condition go into the index. It fits a queue-style table where you often look up only the small set of "waiting to be processed" rows.
- It is much **smaller**, so it fits in memory and is fast.
- When a row outside the condition changes, the index is not touched, so the **write cost drops too.**
- The WHERE of the query must **imply** the WHERE of the index, or the planner cannot use it.
- With [[CREATE UNIQUE INDEX … WHERE …]] you can also express conditional uniqueness, such as "unique only among active rows".

### Expression index: index the result of a calculation
~~~sql
CREATE INDEX ON customers (lower(email));
-- now WHERE lower(email) = 'a@example.com' can use the index
~~~
The query must use **exactly the same expression.** An index on [[lower(email)]] is useless for a condition on [[upper(email)]].

### Sargable: a condition the index can use as a search argument
A B-tree is sorted by the **column value itself.** If you wrap the column in a function, a cast or an operation, the database cannot use that order, so it cannot use the index. There is one rule: **leave the column alone and move the calculation to the constant side.**

| Form that cannot use the index | Fixed form |
|---|---|
| [[extract(year FROM ts) = 2025]] | [[ts >= '2025-01-01' AND ts < '2026-01-01']] |
| [[ts::date = '2025-06-01']] | [[ts >= '2025-06-01' AND ts < '2025-06-02']] |
| [[price * 2 > 500]] | [[price > 250]] |
| [[ts + interval '7 days' > X]] | [[ts > X - interval '7 days']] |
| [[name LIKE '%kim']] | [[LIKE 'kim%']] with a fixed prefix, or a dedicated index such as trigram |
| [[lower(email) = 'x']] | If you cannot change the expression, use an expression index |

> A favorite interview question: "Why does a function on a column in the WHERE clause make the query slow?" Because the database can no longer use the sort order of the index, so it reads everything.
`,
      steps: [
        { say: `This is the baseline for a "queue" query that fetches the 20 oldest pending orders.` },
        { say: `Create a partial index that holds only the pending rows. For comparison, also create a normal index that holds all rows, and compare the sizes. Predict before you run it: how many times bigger will the normal index be than the partial index?`, note: `Pending orders are a tiny part of the table, so the partial index is much smaller. No matter how many completed orders pile up, this index does not grow.` },
        { say: `Drop the normal index and see which queries use the partial index and which cannot.`, note: `The pending query uses the partial index and has no Sort either. The completed query cannot use it, because those rows are not in the index at all.` },
        { say: `This is a sargable experiment. Create an index on event_time and look at the plan of a query that casts the column to a date before comparing. Will it use the index?`, note: `It is a Seq Scan even though the index exists. The index is sorted by the value of event_time. It is not sorted by event_time::date.` },
        { say: `Fix it with a range condition that does not touch the column, so that it returns the same result.`, note: `Now the database reads only one day's range from the index. Make it a habit to write date conditions as a half-open interval (>= start, < next day).` },
        { say: `When you cannot change the expression, index the expression itself. Create an expression index for a case-insensitive email search and check the plan. Then clean up the practice index.` },
      ],
      problems: {
        'p04-p1': {
          prompt: `A processing queue runs the query below several times a second. Pending orders are a tiny part of the table. Create a **partial index** that holds **only the pending rows** and is sorted by order_ts.

[[SELECT order_id, order_ts FROM orders WHERE status = 'pending' ORDER BY order_ts LIMIT 20]]`,
          hints: [`CREATE INDEX … ON table (column) WHERE condition;`, `The index key is order_ts, which is used for sorting.`, `CREATE INDEX … ON orders (order_ts) WHERE status = 'pending';`],
          explain: `A normal index (status, order_ts) also makes this query fast. But it holds all the completed orders too, which you will never look up again, so it keeps growing. A partial index holds only the rows still in the queue. It is small and puts less load on writes.`,
          expectMessage: `You need a partial index whose key is order_ts and which has the condition WHERE status = 'pending'.`,
        },
        'p04-p2': {
          prompt: `Setup: an index on orders (order_ts) already exists. The query below wraps the column in a function, so it cannot use that index. Rewrite it in a form that **returns the same result** and can use the index. Then run it with **EXPLAIN (COSTS OFF)** in front. The plan must show an index scan.

[[SELECT count(*) FROM orders WHERE extract(year FROM order_ts) = 2024 AND extract(month FROM order_ts) = 3]]`,
          hints: [`March 2024 is "on or after March 1 and before April 1".`, `WHERE order_ts >= '2024-03-01' AND order_ts < '2024-04-01'`, `Do not forget to put EXPLAIN (COSTS OFF) at the very front.`],
          explain: `A column wrapped in extract() cannot use the order of the index. If you write the same period as a range condition that does not touch the column, the database reads only that range from the index. If you write the end as "< the 1st of next month", you also cannot miss a time after 23:59:59 on the last day of the month.`,
          expectMessage: `Put EXPLAIN (COSTS OFF) in front of the query, and write the condition as a half-open interval: order_ts >= '2024-03-01' AND order_ts < '2024-04-01'.`,
        },
        'p04-p3': {
          prompt: `The login screen looks up an email address without regard to case. You cannot change the query. Create an **expression index** so that this query uses an index.

[[SELECT customer_id FROM customers WHERE lower(email) = 'someone@example.com']]`,
          hints: [`In the index definition, write an expression instead of a column.`, `CREATE INDEX … ON customers (lower(email));`],
          explain: `The email column already has a UNIQUE index. But it is sorted by the original value, so it cannot serve a condition on lower(email). An expression index stores the calculated values in sorted order. If the query uses the same expression, the database uses the index for the search as it is.`,
          expectMessage: `You must create the index with exactly the same expression as the query: lower(email).`,
        },
      },
      paper: { task: `Rewrite each condition below by hand into a sargable form, one that can use an index. Assume the column in parentheses has a normal B-tree index.

| # | Original condition | Index |
|---|---|---|
| 1 | extract(year FROM order_ts) = 2025 | (order_ts) |
| 2 | order_ts::date = '2025-06-01' | (order_ts) |
| 3 | price * 2 > 500 | (price) |
| 4 | order_ts + interval '30 days' >= '2025-12-31' | (order_ts) |
| 5 | coalesce(coupon_code, 'NONE') = 'NONE' | (coupon_code) |
| 6 | lower(email) = 'a@example.com' | (email) |

7. You have a partial index (order_ts) WHERE status = 'pending'. Choose the queries that can use this index.
(a) WHERE status = 'pending' AND order_ts > X　(b) WHERE order_ts > X　(c) WHERE status IN ('pending', 'cancelled')` },
    },
  },
};
