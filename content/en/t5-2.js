export default {
  lessons: {
    'r06-bplus-tree': {
      read: `
### Why B+Tree and not a binary tree
On disk, the expensive part is not computation. It is the **number of pages you read (I/O)**. A binary search tree stores one key per node, so with 1 million rows its height is about 20. Finding one value costs 20 page reads.

In a **B+Tree**, one node is **one page**, and it holds hundreds of keys. The number of children one node points to is called the **fan-out**. With a fan-out of 100, three levels point to 100 × 100 × 100 = 1 million entries. So a real B+Tree is usually only 3 to 4 levels high.

### Structure: signposts and real data
- **Internal node**: it only gives directions. It has k keys and k+1 child pointers. The keys here are called separator keys.
- **Leaf node**: it holds the real entries. Each entry has a key and the location of its row in the table (the record id).
- All leaves are at the **same depth** (the tree is balanced), and each leaf is **linked** to its neighbors.
- The keys inside a node are always **sorted**.

To make the figures easy to follow by hand, this lesson allows **at most 3 keys per node**. The rule is: "less than the separator key goes left, **greater than or equal goes right**".

~~~fig
{"type":"btree","caption":"Searching for key 31: at the root, 31 is greater than or equal to 20, so we go down to the right leaf","levels":[[{"keys":[20]}],[{"keys":[5,12]},{"keys":[20,31,40]}]],"hl":[31]}
~~~

### Lookup and range scan
- **Point lookup**: start at the root and compare with the separator keys, going down one level at a time. The number of pages you read equals the height of the tree.
- **Range scan**: go down **once** to the leaf that holds the start value, then follow the leaf links sideways. This is why [[BETWEEN]], [[<]] and [[ORDER BY]] get faster with a B+Tree.

### Insert and split
A new key always goes into a **leaf**. If the leaf has room, you insert the key in sorted position and you are done. If it has no room, you split it.

1. **Leaf split**: cut the overflowing leaf in half. **Copy the first key of the right leaf up to the parent** (copy up). The key also stays in the leaf, because the real data lives only in leaves.
2. **Internal node split**: if the parent overflows too, cut it in half and **move the middle key up** (push up). This time the key does not stay below, because keys in internal nodes are only signposts.
3. If the root splits, a new root is created and the **height grows by 1**. A B+Tree grows upward, not downward. That is why it always stays balanced.

If you insert 35 into the tree above, the right leaf overflows with four keys: 20, 31, 35, 40. Split it into 20, 31 and 35, 40, and copy 35 up to the parent.

~~~fig
{"type":"btree","caption":"After inserting 35: the leaf split and 35 was copied to the parent (35 also stays in the leaf)","levels":[[{"keys":[20,35]}],[{"keys":[5,12]},{"keys":[20,31]},{"keys":[35,40]}]],"hl":[35]}
~~~

Delete works the other way. If a node becomes less than half full, it borrows from a neighbor (redistribute) or merges with it (merge). This is the simplified version. Real systems often postpone merging.

### Clustered and non-clustered
- **Clustered index**: the table rows themselves are stored in index key order. The primary key in MySQL InnoDB works this way.
- **Non-clustered index**: the index leaf only points to the row location, and the rows live separately in a heap. **All PostgreSQL indexes are of this kind.** The [[CLUSTER]] command sorts the table once. It does not keep later inserts in order.

The PostgreSQL B-tree uses the Lehman–Yao design (a B-link tree). Its leaves are linked in both directions, and other sessions can keep reading while a split is in progress. You can see an index used in a query plan in [Performance track · B-tree index](#/l/p02-btree-index).

> In an interview: "A B+Tree has a large fan-out, so it is short, so it needs little disk I/O. Data lives only in the leaves, and the leaves are linked, so range scans are fast." These two sentences are the key.
`,
      steps: [
        { say: `To look inside a B-tree, you need the pageinspect extension. Enable it, then look at the metadata of the primary key index on orders. root is the root page number. level is the height of the root (leaves are level 0).` },
        { say: `Now look at the root page you just found (page 3). type r means root. live_items is the number of entries on this page. One root page is enough to direct us to 9,000 orders.` },
        { say: `These are the entries inside the root. The first number in ctid is the child page number, and data is the separator key. It is hex with reversed byte order, so 6f 01 is 0x016f = 367. The first entry has no key. It means "the leftmost child".` },
        { say: `Now look at one leaf page. type l means leaf. btpo_prev and btpo_next are the page numbers of the left and right leaves. A range scan follows these links.`, note: `One leaf holds about 360 entries. An int key is small, so hundreds fit in an 8 kB page. That is exactly what a large fan-out means.` },
        { say: `Now watch the tree grow. 300 keys fit in a single leaf. The root is the leaf, and level is 0.` },
        { say: `Insert 700 more. The leaf overflows and splits, a new root is created, and level becomes 1. The root page number changes too. The tree grows upward.`, note: `The bt_demo table you create here is dropped automatically when the next step grades the problem.` },
      ],
      problems: {
        'r06-p1': {
          prompt: `A B+Tree **leaf node** overflows and splits. Which statement about the key that goes up to the parent is correct?`,
          choices: [`The middle key moves up to the parent and disappears from the leaf`, `The first key of the right leaf is copied to the parent and also stays in the leaf`, `The largest key moves up to the parent`, `Nothing goes up to the parent, and only the leaves are linked together`],
          explain: `A leaf split is a copy (copy up). The real data entries must stay in the leaf, so the key remains there. "The middle key moves up and disappears from below" is the rule for an internal node split (push up). Mixing up the two is the most common mistake.`,
        },
        'r06-p2': {
          prompt: `A B+Tree has a fan-out of 100. An internal node points to 100 children, and a leaf holds 100 entries. If all **three levels (root, internal node, leaf)** are full, how many entries does the tree hold?`,
          unit: `entries`,
          hints: [`Number of internal nodes the root points to × number of leaves one internal node points to × entries per leaf`],
          explain: `The root has 100 internal nodes, each internal node has 100 leaves, and each leaf has 100 entries. 100 × 100 × 100 = 1,000,000 entries. One more level would give 100 million. With a large fan-out, the height grows very slowly.`,
        },
        'r06-p3': {
          prompt: `The three-level B+Tree above is a **non-clustered index**. How many pages must you read to find one row by key? Assume no page is in memory.`,
          unit: `pages`,
          hints: [`One page per level while you walk down the index.`, `A leaf of a non-clustered index holds the row location, not the row.`],
          explain: `In the index, you read 1 root page + 1 internal page + 1 leaf page = 3 pages. The leaf only gives you the row location, so you read 1 more table (heap) page. 3 + 1 = 4 pages. With a clustered index, the leaf holds the row, so it would be 3 pages.`,
        },
        'r06-p4': {
          prompt: `How does a B+Tree handle a range scan such as [[WHERE k BETWEEN 100 AND 200]]?`,
          choices: [`It goes down from the root again for every value from 100 to 200`, `It reads all leaves from start to end and picks the keys in the range`, `It only reads the keys in the internal nodes, so it never reads a leaf`, `It goes down once to the leaf that holds 100, then follows the leaf links sideways until it passes 200`],
          explain: `The leaves are linked in key order. So you go down only once to the start point, then read sideways. Going down from the root for each value is only needed in a tree without leaf links. Internal nodes hold only separator keys and no real entries, so you cannot skip the leaves either.`,
        },
        'r06-p5': {
          prompt: `Use pageinspect to check the **root page of orders_pkey**. Find its type, live_items and btpo_level. Find the root page number with [[bt_metap]].`,
          hints: [`Use SELECT root FROM bt_metap('orders_pkey') to get the root page number.`, `bt_page_stats('orders_pkey', page_number) returns the summary of that page.`, `The second argument must be an int. If you pass a subquery, add ::int at the end.`],
          explain: `live_items = 25 means the root points to 25 leaves. About 366 orders per leaf gives 25 leaves for 9,000 orders. btpo_level 1 means there is only one level of leaves below the root, so finding one row through this index reads only 2 index pages.`,
        },
      },
      paper: { task: `Start with an empty B+Tree. The rules are the same as in the text.

- At most **3 keys** per node. A key greater than or equal to a separator key goes right.
- If a leaf overflows (4 keys), split it 2 / 2 and **copy** the first key of the right leaf to the parent.
- If an internal node overflows (4 keys), split it into 2 on the left / 1 in the middle / 1 on the right, and **move** the middle key up.

1. Insert these keys in order: 8, 3, 15, 22, 10, 30, 1, 18, 25, 27
2. Redraw the whole tree each time a node splits. You will draw four figures in total.
3. Which key insertion made the tree grow taller?
4. In the final tree, write the nodes you visit, from the top, when you search for key 18.
5. In the final tree, in how many places does 22 appear? In how many places does 27 appear? Explain why in one sentence.`, answer: `Up to **8, 3, 15**, everything fits in one leaf (3, 8, 15). Inserting **22** overflows it, and this is the first split. 15 is copied up and a new root is created.

~~~fig
{"type":"btree","caption":"After inserting 22 — height 2","levels":[[{"keys":[15]}],[{"keys":[3,8]},{"keys":[15,22]}]],"hl":[22]}
~~~

**10** goes into the left leaf (3, 8, 10). **30** goes into the right leaf (15, 22, 30). Inserting **1** overflows the left leaf. Split it into 1, 3 and 8, 10, and copy 8 up.

~~~fig
{"type":"btree","caption":"After inserting 1","levels":[[{"keys":[8,15]}],[{"keys":[1,3]},{"keys":[8,10]},{"keys":[15,22,30]}]],"hl":[1]}
~~~

**18** is at least 15, so it goes to the third leaf and overflows it. Split into 15, 18 and 22, 30, and copy 22 up.

~~~fig
{"type":"btree","caption":"After inserting 18 — the root is full","levels":[[{"keys":[8,15,22]}],[{"keys":[1,3]},{"keys":[8,10]},{"keys":[15,18]},{"keys":[22,30]}]],"hl":[18]}
~~~

**25** goes into the last leaf (22, 25, 30). Inserting **27** overflows that leaf. It splits into 22, 25 and 27, 30, and 27 goes up. Now the root overflows with 8, 15, 22, 27. Internal node split: 8, 15 on the left / 22 moves up / 27 on the right.

~~~fig
{"type":"btree","caption":"After inserting 27 — height 3","levels":[[{"keys":[22]}],[{"keys":[8,15]},{"keys":[27]}],[{"keys":[1,3]},{"keys":[8,10]},{"keys":[15,18]},{"keys":[22,25]},{"keys":[27,30]}]],"hl":[27]}
~~~

- **Question 3**: when you insert 22 (height 1 to 2) and when you insert 27 (height 2 to 3). The root split both times.
- **Question 4**: root (22) → 18 is less than 22, so go to the left internal node (8, 15) → 18 is greater than or equal to 15, so take the third child → leaf (15, 18).
- **Question 5**: 22 appears in two places (the root and a leaf). 27 also appears in two places (an internal node and a leaf). A key that goes up from a leaf is a copy, so it stays in the leaf. 22 was **moved** up when the internal node split, so it is not in the middle level.` },
      cards: [
        { q: `What is fan-out in a B+Tree, and why does it matter?`, a: `It is the number of children one node points to. With a fan-out of hundreds, the tree is only 3 to 4 levels high, so a lookup reads few pages (I/O).` },
        { q: `Where are the real data entries in a B+Tree? What do internal nodes hold?`, a: `The data entries (a key and the row location) are only in leaf nodes. Internal nodes hold only separator keys, which give directions, and child pointers.` },
        { q: `How does the key that goes up to the parent differ between a leaf split and an internal node split?`, a: `When a leaf splits, the first key of the right leaf is copied to the parent (copy up). The key also stays in the leaf. When an internal node splits, the middle key is moved up (push up). It does not stay below.` },
        { q: `Why is a B+Tree good at range scans?`, a: `The leaf nodes are linked together in key order. You go down once to the start value, then follow the links sideways.` },
        { q: `What is the difference between a clustered and a non-clustered index? Which one is PostgreSQL?`, a: `In a clustered index, the table rows themselves are stored in index key order. A non-clustered index only points to the row location. All PostgreSQL indexes are non-clustered, and the rows live separately in a heap.` },
      ],
    },
    'r07-external-sort': {
      read: `
### When the data does not fit in memory
Sorting is used not only by [[ORDER BY]], but also by [[DISTINCT]], [[GROUP BY]] and sort-merge join. If the data fits in memory (in PostgreSQL, [[work_mem]]), quicksort finishes the job. If it does not fit, you must use disk. This is **external merge sort**.

### Two phases: make runs, then merge them
First, the symbols. **N** is the number of pages of data to sort. **B** is the number of memory pages (buffers) available for sorting.

1. **Pass 0 — make runs**: read B pages at a time, sort them in memory, and write them to disk. Each sorted chunk is called a **run**. This makes ⌈N ÷ B⌉ runs.
2. **Pass 1, 2, … — merge**: read several runs from the front at the same time and merge them into one. One buffer page is needed to collect the output, so you can merge **B − 1 runs** at a time. Repeat until only one run is left.

### A small example: N = 8, B = 3
~~~fig
{"type":"boxes","caption":"Sorting 8 pages with 3 buffer pages: 3 runs → 2 runs → 1 run","rows":[{"label":"Input","cells":[{"t":"8 pages (unsorted)","c":"muted"}]},{"label":"Pass 0","cells":[{"t":"Run, 3 pages","c":"accent","w":3},{"t":"Run, 3 pages","c":"accent","w":3},{"t":"Run, 2 pages","c":"accent","w":2}]},{"label":"Pass 1","cells":[{"t":"Run, 6 pages","c":"accent","w":6},{"t":"Run, 2 pages","c":"accent","w":2}]},{"label":"Pass 2","cells":[{"t":"Run, 8 pages (fully sorted)","c":"ok"}]}]}
~~~

- Pass 0: ⌈8 ÷ 3⌉ = 3 runs are created.
- Pass 1: merge B − 1 = 2 runs at a time. The number of runs drops to 2.
- Pass 2: merge the last 2 runs. One run. Done.

There are 3 passes in total. Each pass reads every page once and writes every page once, so the cost is 2 × N × number of passes = 2 × 8 × 3 = **48 I/Os**. This follows the textbook convention, which also counts the write of the final result.

### Formulas
- Number of passes = 1 + ⌈log ⌈N ÷ B⌉⌉. The base of the log is B − 1.
- Total I/O = 2 × N × number of passes

If the log feels unfamiliar, count it this way. Divide the number of runs by B − 1 and round up. Repeat until you reach 1. Count the repeats, then add 1 for pass 0. A bigger B means fewer runs and more runs merged at once. So a small increase in memory can cut the number of passes a lot.

### Ways to reduce or avoid sorting
- **Top-N**: [[ORDER BY … LIMIT 10]] does not need to sort everything. Keep a small heap with the best 10 and scan the data once.
- **Index**: the leaves of a B+Tree are already sorted. If the sort key has an index, you just read it in order.
- **Hash**: if you only need to group equal values and do not need order, use a hash instead of a sort.

### Aggregation: sort or hash
| Method | How it works | When it wins |
|---|---|---|
| Sort aggregation | Sort by the group key, then accumulate while the same key continues | The input is already sorted, or the result must come back sorted by that key |
| Hash aggregation | Keep one running value per group in a hash table | Order is not needed. Usually faster |

In a PostgreSQL query plan, these appear as GroupAggregate and HashAggregate.

> In an interview: "Data larger than memory is sorted with external merge sort. First sort memory-sized chunks to make runs, then merge B − 1 runs at a time. Each pass reads and writes everything once, so the cost is 2N times the number of passes."
`,
      steps: [
        { say: `Sort the 95,000 rows of events. They do not fit in the default work_mem (4MB). On the Sort Method line, find external merge and the Disk usage. On the Buffers line, find temp read / written (the number of pages read and written in temporary files).` },
        { say: `Now give it plenty of memory. The same sort finishes with quicksort and no disk, and the temp numbers disappear.` },
        { say: `Now do the opposite and give it very little memory. There are many more runs, so the merge needs several rounds, and temp read / written is much larger than at first. PostgreSQL does not show the number of passes directly. Estimating it from these numbers is the closest observation you can make.`, note: `The PostgreSQL implementation is more refined than the textbook version, but the idea is the same. It sorts memory-sized chunks to make runs, and merges many runs at once.` },
        { say: `Set work_mem back and look at Top-N. With LIMIT 10, it does not sort everything and only keeps a small heap. Check the Sort Method and how many kB of Memory it uses.` },
        { say: `These are the two aggregation methods. The default is hash aggregation (HashAggregate). If you turn hashing off, the plan becomes sort aggregation (GroupAggregate on top of a Sort). The last line resets the setting.` },
        { say: `Finally, see how an index removes the sort. order_id has a primary key index, so there is no Sort node. order_ts has no index, so a Sort appears.` },
      ],
      problems: {
        'r07-p1': {
          prompt: `You sort a table of N = 1,000 pages with external merge sort and a buffer of B = 11 pages. **How many passes** are there in total? Count pass 0, which makes the runs.`,
          unit: `passes`,
          hints: [`The number of runs after pass 0 is ⌈N ÷ B⌉.`, `You merge B − 1 runs at a time. How many merge rounds do you need to reach 1 run?`],
          explain: `Pass 0: ⌈1,000 ÷ 11⌉ = 91 runs. You merge B − 1 = 10 runs at a time, so 91 → ⌈91 ÷ 10⌉ = 10 → ⌈10 ÷ 10⌉ = 1. That is 2 merge passes plus pass 0, so 3 passes. By the formula: 1 + ⌈log 91⌉ (base 10) = 1 + 2 = 3.`,
        },
        'r07-p2': {
          prompt: `What is the **total I/O** of the same sort (N = 1,000 pages, 3 passes)? Each pass reads every page once and writes every page once.`,
          unit: `I/Os`,
          hints: [`Total I/O = 2 × N × number of passes`],
          explain: `2 × 1,000 × 3 = 6,000. That is 6 times the cost of just reading the table once (1,000). If you raise the buffer to B = 33, there are ⌈1,000 ÷ 33⌉ = 31 runs, and you can merge up to 32 at once. The passes drop to 2 and the cost drops to 4,000.`,
        },
        'r07-p3': {
          prompt: `A table with 95,000 rows has no index. What is the most efficient way to run [[ORDER BY event_time DESC LIMIT 10]]?`,
          choices: [`Run an external merge sort on everything, then return the first 10`, `Sort only the first 10 rows you read and return them`, `Keep a heap of the 10 largest values and scan the whole table once`, `Put all rows into a hash table, then take out 10`],
          explain: `You do not know which rows are in the top 10, so you must read everything once. But you do not need to sort. Just keep the 10 largest values seen so far in a heap (top-N heapsort). It uses memory for only 10 rows and never spills to disk. Looking only at the first 10 rows gives a wrong result, and a hash cannot produce an order.`,
        },
        'r07-p4': {
          prompt: `When is **sort aggregation better** than hash aggregation for [[GROUP BY]]?`,
          choices: [`There are few groups and the result order does not matter`, `The input is already sorted by the group key, or the result must be returned sorted by that key`, `The only aggregate function is count(*)`, `The table has many NULLs`],
          explain: `Most of the cost of sort aggregation is the sort. If the input is already sorted, for example through an index, that cost is 0. If the query has an ORDER BY, the sort you needed anyway does double duty. When there are few groups and order does not matter, hash aggregation is actually at its best.`,
        },
        'r07-p5': {
          prompt: `The sort below uses disk with the default settings (external merge). **Change one setting** so that the same sort finishes in memory. The grader checks that the plan of this query shows Sort Method: quicksort.

~~~sql
SELECT * FROM events ORDER BY event_time;
~~~`,
          hints: [`The memory one sort can use is set by work_mem.`, `In the walkthrough, this sort used about 9MB of memory. Set it larger than that.`, `SET work_mem = '32MB';`],
          explain: `work_mem is the upper limit of memory that one sort or one hash can use. If a query has several sorts, the limit applies to each. It is also multiplied by the number of queries running at the same time. So you usually do not raise it for the whole server. You raise it only in the session that needs a big sort.`,
          expectMessage: `Raise work_mem enough for this whole sort to fit. The Sort Method in the check query must be quicksort.`,
        },
      },
      paper: { task: `You sort a table of N = 50 pages with external merge sort and a buffer of B = 4 pages.

1. How many runs does pass 0 create, and how many pages is each run?
2. How many runs can you merge at a time? Why is it not B?
3. Write a table with the number and size of the runs after each pass, until you reach one run.
4. How many passes are there in total, and what is the total I/O?
5. Recompute the number of passes with the formula (1 + ⌈log ⌈N ÷ B⌉⌉, base B − 1) and check that it matches question 4.
6. If you raise the buffer to B = 8, what happens to the number of passes and the total I/O?`, answer: `1. ⌈50 ÷ 4⌉ = 13 runs. There are 12 runs of 4 pages and 1 run of 2 pages.
2. B − 1 = 3 runs. One buffer page must be used to collect the merged output and write it to disk.
3. Table:

| Pass | Number of runs | Run sizes |
|---|---|---|
| 0 | 13 | 12 runs of 4 pages, 1 run of 2 pages |
| 1 | 5 | 4 runs of 12 pages, 1 run of 2 pages |
| 2 | 2 | 36 pages, 14 pages |
| 3 | 1 | 50 pages |

4. 4 passes. Total I/O = 2 × 50 × 4 = 400.
5. ⌈50 ÷ 4⌉ = 13. For a log with base 3: 3 × 3 = 9 is less than 13, and 3 × 3 × 3 = 27 is at least 13, so ⌈log 13⌉ = 3. 1 + 3 = 4. It matches.
6. There are ⌈50 ÷ 8⌉ = 7 runs. You can merge up to 7 at a time, so one merge finishes the job. That is 2 passes, and total I/O = 2 × 50 × 2 = 200. Doubling the memory cut the cost in half.` },
      cards: [
        { q: `What are the two phases of external merge sort?`, a: `1. Read memory-sized chunks and sort them to make runs. 2. Merge B − 1 runs at a time, and repeat until one run is left.` },
        { q: `What is a run, and how many runs does pass 0 create?`, a: `A run is one sorted chunk of data. If the data is N pages and the buffer is B pages, pass 0 creates ⌈N ÷ B⌉ runs.` },
        { q: `With B buffer pages, why can you merge only B − 1 runs at a time and not B?`, a: `One buffer page must be used as the output page. It collects the merged result before it is written to disk.` },
        { q: `What is the total I/O formula for external merge sort?`, a: `2 × N × number of passes. Each pass reads and writes every page once. The number of passes is 1 + ⌈log ⌈N ÷ B⌉⌉, and the base of the log is B − 1.` },
        { q: `Why is ORDER BY … LIMIT 10 much cheaper than a full sort?`, a: `You only need to keep a small heap with the top 10 and scan the data once (top-N heapsort). It uses almost no memory and never spills to disk.` },
      ],
    },
    'r08-join-costs': {
      read: `
### Same result, very different cost
The result of joining two tables is the same whatever algorithm you use. What changes is the **number of pages you read**. The optimizer estimates the cost with the formulas below and picks the cheapest method.

### Notation
| Symbol | Meaning | Example in this lesson |
|---|---|---|
| R, S | The two tables to join | R is the big table, S is the small table |
| M, m | Number of pages and rows in R | M = 400, m = 20,000 |
| N, n | Number of pages and rows in S | N = 50, n = 2,000 |
| B | Number of buffer pages available for the join | B = 12 |

Cost is counted in **page I/Os**. We leave out the cost of writing the result, because it is the same for every algorithm. The table in the outer loop is called the outer table, and the other one is the inner table.

### 1. Nested loop join
- **Simple**: for **every row** of the outer table, scan the whole inner table. Cost = M + m × N.
  With R as the outer table: 400 + 20,000 × 50 = 1,000,400.
- **Block**: load B − 2 pages of the outer table into memory, and scan the inner table once for each chunk. One buffer page reads the inner table and one page writes the output. Cost = M + ⌈M ÷ (B − 2)⌉ × N.
  With R as the outer table: 400 + ⌈400 ÷ 10⌉ × 50 = 2,400. With S as the outer table: 50 + ⌈50 ÷ 10⌉ × 400 = 2,050. **It is cheaper to put the smaller table on the outer side.**
- **Index**: if the join key of the inner table has an index, then for every outer row you search the index instead of scanning the whole inner table. If one lookup costs C, the cost = M + m × C.
  With C = 3: 400 + 20,000 × 3 = 60,400. It is strongest when the outer table has few rows. If the outer table has only 100 rows, the inner side costs 100 × 3 = 300.

### 2. Sort-merge join
Sort both tables by the join key, then scan both once, like closing a zipper, and match the rows. Cost = sort R + sort S + (M + N).
With B = 12, sorting R takes 3 passes, so 2 × 400 × 3 = 2,400. Sorting S takes 2 passes, so 2 × 50 × 2 = 200. The merge costs 450. The total is 3,050. The sort cost uses the formula from the [previous lesson](#/l/r07-external-sort). If the input is already sorted (for example through an index), the sort cost disappears and only M + N is left.

### 3. Hash join
Build a hash table from the smaller table (the build side). Then, for each row of the bigger table (the probe side), look it up in the hash table. If the hash table fits in memory, you read each table only once, so the cost is M + N.

If it does not fit in memory, use a **Grace hash join**. Split both tables into partitions with the same hash function and write them to disk. Then read the partitions with the same number back and join them. You read, write and read both tables again, so cost = 3 × (M + N) = 3 × 450 = 1,350. This assumes that one partition fits in memory.

~~~fig
{"type":"boxes","caption":"Grace hash join: equal hash values land in partitions with the same number, so we only match pairs","rows":[{"label":"Partition R by hash","cells":[{"t":"R0","c":"accent"},{"t":"R1","c":"accent"},{"t":"R2","c":"accent"}]},{"label":"Partition S by the same hash","cells":[{"t":"S0","c":"ok"},{"t":"S1","c":"ok"},{"t":"S2","c":"ok"}]},{"label":"Join partition pairs","cells":[{"t":"R0 ⋈ S0"},{"t":"R1 ⋈ S1"},{"t":"R2 ⋈ S2"}]}]}
~~~

A hash join works **only with an equality (=) condition**. For inequality or range conditions, a hash value cannot find the matching rows.

### At a glance
| Algorithm | Cost | Example |
|---|---|---|
| Simple nested loop (R is outer) | M + m × N | 1,000,400 |
| Index nested loop (R is outer) | M + m × C | 60,400 |
| Sort-merge | sort + M + N | 3,050 |
| Block nested loop (S is outer) | N + ⌈N ÷ (B − 2)⌉ × M | 2,050 |
| Grace hash | 3 × (M + N) | 1,350 |

You can see the three algorithms change in a real query plan in [Performance track · Join algorithms](#/l/p05-join-algorithms).

> In an interview: "A nested loop re-reads the inner table for every outer row, so it is the most expensive. If the outer table is small and the inner table has an index, an index nested loop is good. For an equality join of two big tables, a hash join is usually cheapest. If the inputs are already sorted, a sort-merge join is a good choice."
`,
      steps: [
        { say: `Look up the M and N of the formulas in the real tables. relpages is the number of pages, and reltuples is the number of rows (statistics recorded by ANALYZE).` },
        { say: `Let us force a simple nested loop. Turn off hash joins, merge joins and index use, and keep only 20 customers as the outer table. Look at loops on the inner Seq Scan on orders. It re-reads the whole inner table (9,000 rows) once for each outer row (20). This is m × N.`, note: `Rows Removed by Join Filter is the number of discarded pairs out of 20 × 9,000 = 180,000 pairs. Most comparisons were wasted. PostgreSQL has no separate block nested loop like the textbook, so what you see here is a simple nested loop.` },
        { say: `Now an index nested loop. Reset the settings, then turn off only hash and merge joins. For each of the 9,000 rows in orders, it does one lookup in the primary key index of customers (loops=9000). This is m × C.` },
        { say: `If you reset all settings, the optimizer picks a hash join. Look at the small table (customers, 600 rows) under the Hash node. The small side is the build side. Batches: 1 means the hash table fit entirely in memory.` },
        { say: `Finally, the sort-merge join. orders must be sorted by customer_id, so a Sort is added. customers has a primary key index that is already sorted, so there is no Sort. When you are done, reset the settings.` },
      ],
      problems: {
        'r08-p1': {
          prompt: `R has 600 pages, S has 90 pages, and the buffer is B = 32 pages. What is the cost, in I/Os, of a **block nested loop join with S as the outer table**? Leave out the cost of writing the result.`,
          unit: `I/Os`,
          hints: [`Cost = outer pages + ⌈outer pages ÷ (B − 2)⌉ × inner pages`, `You load B − 2 = 30 pages of the outer table into memory at a time.`],
          explain: `Loading the outer table S 30 pages at a time gives ⌈90 ÷ 30⌉ = 3 chunks. For each chunk, you read the whole inner table R (600 pages) once. 90 + 3 × 600 = 1,890.`,
        },
        'r08-p2': {
          prompt: `If you join the same two tables (R with 600 pages, S with 90 pages) with a **Grace hash join**, what is the cost in I/Os?`,
          unit: `I/Os`,
          hints: [`You read both tables and write them out as partitions, then read the partitions again.`, `Cost = 3 × (M + N)`],
          explain: `3 × (600 + 90) = 2,070. In this example, the block nested loop from the previous question (1,890) is actually cheaper. When the small table fits in just a few memory chunks, a block nested loop is good enough. The bigger both tables are compared to memory, the more a hash join wins.`,
        },
        'r08-p3': {
          prompt: `In a nested loop join, why is it **better to put the smaller table on the outer side**?`,
          choices: [`Because the number of times the inner table is re-read is set by the number of outer rows (or chunks, in the block method)`, `Because the outer table does not have to be read from disk`, `Because a small table always has an index`, `Because the join produces fewer result rows`],
          explain: `In the cost M + m × N, the part that gets multiplied is the size of the outer table. The smaller the outer table, the fewer times you re-read the inner table. The join result is exactly the same whichever table is the outer one, so "the join produces fewer rows" is wrong.`,
        },
        'r08-p4': {
          prompt: `Which of these join conditions **cannot use a hash join**?`,
          choices: [`o.customer_id = c.customer_id`, `o.order_ts >= p.valid_from AND o.order_ts < p.valid_to`, `lower(a.email) = lower(b.email)`, `a.x = b.x AND a.y = b.y`],
          explain: `A hash join finds matches because equal values give the same hash and land in the same bucket, so it needs an equality condition. A hash value cannot find nearby values for a range condition. An equality with a function, or an AND of several equalities, is fine, because the whole expression can serve as the hash key.`,
        },
        'r08-p5': {
          prompt: `Find the real values of M and N used in the formulas. Get the table name (relname) and the number of pages (relpages) of **orders and customers**, ordered by name ascending.`,
          hints: [`The page count of each table is in the system catalog pg_class.`, `WHERE relname IN ('orders', 'customers')`],
          explain: `customers has 8 pages and orders has 78 pages. With tables this small, PostgreSQL builds a hash table from customers and joins in memory, and the cost is about M + N = 86 pages. The formulas above make a real difference when the tables are much larger than memory.`,
        },
      },
      paper: { task: `You join two tables. R has M = 400 pages and m = 20,000 rows. S has N = 50 pages and n = 2,000 rows. The buffer is B = 12 pages. Leave out the cost of writing the result, and compute the following.

1. Simple nested loop, R is the outer table
2. Simple nested loop, S is the outer table
3. Block nested loop, R is the outer table
4. Block nested loop, S is the outer table
5. Index nested loop, R is the outer table, and one index lookup on the inner table costs C = 3
6. Grace hash join
7. Rank the six from cheapest to most expensive. About how many times bigger is the most expensive than the cheapest?
8. If you raise the buffer to B = 52, what does the answer to question 4 become? Is it cheaper than question 6? Explain why in one sentence.`, answer: `1. 400 + 20,000 × 50 = **1,000,400**
2. 50 + 2,000 × 400 = **800,050**
3. 400 + ⌈400 ÷ 10⌉ × 50 = 400 + 40 × 50 = **2,400**
4. 50 + ⌈50 ÷ 10⌉ × 400 = 50 + 5 × 400 = **2,050**
5. 400 + 20,000 × 3 = **60,400**
6. 3 × (400 + 50) = **1,350**
7. Grace hash (1,350) < block, S outer (2,050) < block, R outer (2,400) < index (60,400) < simple, S outer (800,050) < simple, R outer (1,000,400). The most expensive is 1,000,400 ÷ 1,350 ≈ 741 times the cheapest.
8. B − 2 = 50, so 50 + ⌈50 ÷ 50⌉ × 400 = 50 + 400 = **450**. It is cheaper than the Grace hash join (1,350). If all of S fits in memory at once, you only read each table once.` },
      cards: [
        { q: `What is the cost formula of a simple nested loop join, and what does it mean?`, a: `M + m × N. You read the outer table once (M), and for every outer row (m) you re-read the whole inner table (N pages).` },
        { q: `Why is a block nested loop join cheaper than a simple nested loop join?`, a: `The number of times you re-read the inner table drops from the number of outer rows to the number of chunks loaded into memory. The cost is M + ⌈M ÷ (B − 2)⌉ × N.` },
        { q: `In a hash join, what are the build side and the probe side, and which side should the small table be on?`, a: `You build a hash table from the build side, then look up each row of the probe side in it. Put the small table on the build side, so the hash table fits in memory.` },
        { q: `Which join conditions cannot use a hash join?`, a: `Conditions that are not equality (=). A hash value cannot find matches for range or inequality conditions, so you need a nested loop or a sort-merge join.` },
        { q: `When is a sort-merge join a good choice?`, a: `When the inputs are already sorted by the join key (for example through an index), or when the result must come back sorted by that key. You pay no separate sort cost, only M + N.` },
      ],
    },
    'r09-execution-models': {
      read: `
### A plan is a tree of operators
SQL only says "what" you want. The database turns it into a **tree of operators**. This is the query plan. The operators at the bottom read the tables, and the rows flow upward, getting filtered, joined and sorted along the way.

~~~fig
{"type":"tree","caption":"Rows flow from the bottom up. Requests (Next) go the other way, from the top down","root":{"t":"Limit","sub":"only 5 rows","c":[{"t":"Sort","sub":"order_ts DESC","color":"warn","c":[{"t":"Hash Join","sub":"where customer_id matches","c":[{"t":"Seq Scan orders","sub":"status = 'refunded'"},{"t":"Hash","sub":"build the hash table","color":"warn","c":[{"t":"Seq Scan customers"}]}]}]}]}}
~~~

### Three execution models
The way operators pass rows to each other is called the **execution model** (also called the processing model).

| Model | What one call passes | Mostly used in |
|---|---|---|
| Iterator model (Volcano) | **One** row | Most general-purpose databases, such as PostgreSQL and MySQL |
| Materialization model | The **whole** result | In-memory OLTP, mostly for queries with small results |
| Vectorized model | **A batch** of rows (for example 1,000) | Analytics systems such as DuckDB, ClickHouse and Snowflake |

In the **iterator model**, every operator has one function, [[Next()]]. When a parent calls Next() on a child, the child returns one row. Execution starts when the root calls Next(). Requests move down and rows move up. Rows are pulled only as needed, so [[LIMIT]] is cheap to implement. Once you have 5 rows, you simply stop calling.

The downside is that each row causes a chain of function calls through every level. In an analytics query that aggregates 100 million rows, this cost is large. The **vectorized model** passes a batch of rows at a time. This cuts the number of calls, and lets the CPU process a whole batch together. If you pass 1 million rows in batches of 1,000, you need only 1,000 calls.

### Operators that break the pipeline
Some operators **cannot output a single row until they have received all the rows from their child.** These are called pipeline breakers.
- **Sort**: the last row to arrive might need to come first, so it must read everything.
- **Hash** (the build side of a hash join): the join output cannot start until the hash table is complete.
- **HashAggregate**: it does not know which group the last row belongs to, so it must read everything.

That is why [[SELECT * FROM events LIMIT 5]] reads only 5 rows and stops, but adding [[ORDER BY event_time LIMIT 5]] makes it read all 95,000 rows. In the figure above, the two nodes with a different color are the pipeline breakers.

### How to reach a table (access methods)
| Method | How it works | When it wins |
|---|---|---|
| Seq Scan | Read the table from start to end | You need many rows |
| Index Scan | Find locations in the index and fetch rows one by one | You need few rows |
| Bitmap Scan | Use the index to build a map (bitmap) of the needed pages first, then read them in page order | In between. Also when you combine several conditions with OR / AND |

In EXPLAIN output, a more deeply indented line is a child. If you read **from the innermost line upward**, you get the order in which rows flow. You can practice reading plans in [Performance track · How to read EXPLAIN](#/l/p01-explain).

> In an interview: "PostgreSQL uses the iterator model. Each operator pulls rows from its child one at a time with Next(). Analytics systems use the vectorized model, which passes rows in batches to reduce the number of function calls."
`,
      steps: [
        { say: `Read the plan as a tree. Start at the innermost line (Seq Scan) and go up, following the flow of rows. It has the same shape as the figure in the text.` },
        { say: `This is evidence for the iterator model. Limit stops calling its child once it has 5 rows. Check that the actual rows of the Seq Scan is 5, not 95,118.` },
        { say: `It changes when a Sort sits in between. Sort is a pipeline breaker, so it must receive all rows from its child. This time the actual rows of the Seq Scan is 95,118.` },
        { say: `Now run the first query for real and look at the number of rows each operator sent up (actual rows). Hash receives all 600 rows of customers and builds a hash table. Sort receives all 543 rows of the join result before it sends out 5 rows.` },
        { say: `Now look at the three ways to reach a table, one by one. Depending on the condition, Seq Scan, Index Scan or Bitmap Scan is chosen.`, note: `BitmapOr in the third plan combines the bitmaps of the two conditions. It searches the index twice and reads each needed table page only once. The iterator model itself (the Next calls) happens inside PostgreSQL, so you cannot see it directly. The actual rows are its result.` },
      ],
      problems: {
        'r09-p1': {
          prompt: `You run [[SELECT * FROM orders ORDER BY order_ts LIMIT 10]] with the iterator model. orders has 9,000 rows, and order_ts has no index. **How many rows does the Seq Scan at the bottom send up?**`,
          unit: `rows`,
          hints: [`Which operator sits between Limit and Seq Scan?`, `Sort must receive all rows from its child before it can output the first row.`],
          explain: `There is a Sort under the Limit. Sort is a pipeline breaker, so to know the earliest 10 orders it must see all 9,000 rows. So the answer is 9,000 rows, not 10. If order_ts had an index, the scan could read 10 rows in sorted order and stop.`,
        },
        'r09-p2': {
          prompt: `The vectorized model passes rows in batches of 1,000. How many times must an operator call Next() on its child to receive **1,000,000 rows**? Do not count the last call that says "no more rows".`,
          unit: `calls`,
          explain: `1,000,000 ÷ 1,000 = 1,000 calls. With the iterator model, you would need one call per row, so 1,000,000 calls. If operators are stacked five levels deep, the difference repeats at every level. This is why analytics systems use the vectorized model.`,
        },
        'r09-p3': {
          prompt: `Which of these operators is **not a pipeline breaker**?`,
          choices: [`Sort`, `Hash on the build side of a hash join`, `Seq Scan with a Filter`, `HashAggregate`],
          explain: `A Filter receives one row, checks the condition, and passes the row up right away if it passes. It has no reason to wait for other rows. Sort, Hash and HashAggregate must all receive the whole input before they can produce the first result.`,
        },
        'r09-p4': {
          prompt: `Which statement about the iterator (Volcano) model is correct?`,
          choices: [`The bottom operator starts execution and pushes rows up to its parent`, `Execution starts when the root operator calls Next(), and each operator pulls rows from its child one at a time`, `Each operator builds its whole result first and passes it to its parent all at once`, `Each operator must run at the same time in its own thread`],
          explain: `Rows flow from the bottom up, but the top drives the execution. The root calls Next(), and the call goes down level by level (pull). "The bottom pushes rows up" confuses the direction rows flow with the direction control flows. Passing the whole result at once is the materialization model.`,
        },
        'r09-p5': {
          prompt: `A condition needs most of the rows in a table. Why might the optimizer choose a Seq Scan even though an index exists?`,
          choices: [`Because an index can only be used for equality conditions`, `Because going through the index reads scattered pages row by row, which costs more than one sequential pass when you need many rows`, `Because a Seq Scan does not take locks`, `Because the index does not contain the latest data`],
          explain: `An Index Scan finds a location in the index and then reads table pages all over the place (random I/O). It is cheap for a few rows. But if you read most of the table, you touch the same pages many times, which costs more than one sequential read. A B-tree index can also be used for range conditions, so the first choice is wrong.`,
        },
      },
      paper: { task: `Draw the query plan of the query below as a tree. orders has 9,000 rows and customers has 600 rows. There are 543 refunded orders. Only the primary keys have indexes.

~~~sql
SELECT c.name, o.order_id, o.order_ts
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'refunded'
ORDER BY o.order_ts DESC
LIMIT 5;
~~~

1. Draw the tree with six operators (Limit, Sort, Hash Join, Hash, and two Seq Scans). Put the root at the top.
2. Write the "number of rows sent up" next to each operator.
3. Circle the pipeline breakers.
4. In the iterator model, which operator gets its Next() called first?
5. Explain in one sentence why orders is read to the end even though there is a LIMIT 5.`, answer: `~~~fig
{"type":"tree","caption":"Number of rows each operator sends up","root":{"t":"Limit","sub":"5 rows","c":[{"t":"Sort","sub":"receives 543 rows, sends 5","color":"warn","c":[{"t":"Hash Join","sub":"543 rows","c":[{"t":"Seq Scan orders","sub":"reads 9,000 rows, sends 543"},{"t":"Hash","sub":"600 rows","color":"warn","c":[{"t":"Seq Scan customers","sub":"600 rows"}]}]}]}]}}
~~~

- **Question 2**: Seq Scan customers 600 → Hash 600. Seq Scan orders reads 9,000 rows, but sends up only the 543 that pass the condition. Each refunded order has exactly one customer, so Hash Join is also 543. Sort receives all 543 rows, but Limit pulls only 5, so 5. Limit 5.
- **Question 3**: Sort and Hash. Both must receive the whole input before they can output the first row.
- **Question 4**: The root, Limit. The call goes down in turn to Sort → Hash Join → and further down. In the textbook model, the first operator that **produces a row** is Seq Scan customers, because the hash table must be complete before the join can start.
- **Question 5**: To know the 5 most recent refunds, you must see all 543 refunded orders. To find those 543, you must filter all 9,000 rows of orders.` },
      cards: [
        { q: `What is the iterator model (Volcano)?`, a: `Every operator implements Next(), and a parent pulls rows from its child one at a time by calling the child's Next(). PostgreSQL works this way.` },
        { q: `How does the vectorized model differ from the iterator model, and why does it suit analytics systems?`, a: `Next() returns a batch of rows instead of one row. There are fewer function calls per row, and the CPU can process a batch together. So analytics queries that scan many rows run faster.` },
        { q: `What is a pipeline breaker? Give examples.`, a: `It is an operator that cannot output a single row until it has received all the rows from its child. Sort, the build side of a hash join (Hash) and HashAggregate are examples.` },
        { q: `When do you end up reading the whole table even with LIMIT 5?`, a: `When there is a pipeline breaker such as Sort under the LIMIT. You must see every row to know the top 5. An index on the sort key can avoid this.` },
        { q: `When does each of Seq Scan, Index Scan and Bitmap Scan win?`, a: `Seq Scan wins when you read many rows. Index Scan wins when you read few rows. Bitmap Scan is in between: it uses the index to collect the needed pages first, then reads them in page order.` },
      ],
    },
    'r10-optimizer': {
      read: `
### Same SQL, many plans
Even one query that joins three tables has dozens of possible plans. You have to multiply the join orders, the join algorithms and the access method for each table. The **optimizer** picks the plan that it **estimates** to be the cheapest. It uses two methods together.

### 1. Rule-based rewrite
These are transformations that almost always help, without computing any cost.
- **Predicate pushdown**: do not filter after the join. Filter first, then join. Fewer rows go into the join.
- **Projection pushdown**: pick only the needed columns early, so rows get narrower.

~~~fig
{"type":"tree","caption":"Before the rewrite: join everything, then filter","root":{"t":"Filter","sub":"status = 'refunded' AND country = 'KR'","c":[{"t":"Join","c":[{"t":"Scan orders","sub":"9,000 rows"},{"t":"Scan customers","sub":"600 rows"}]}]}}
~~~

~~~fig
{"type":"tree","caption":"After pushing the predicates down: filter first, then join","root":{"t":"Join","c":[{"t":"Scan orders","sub":"status = 'refunded' → 543 rows","hl":true},{"t":"Scan customers","sub":"country = 'KR' → 240 rows","hl":true}]}}
~~~

### 2. Cost-based search
The best join order or algorithm depends on the data. So the optimizer **estimates the cost** of each candidate plan and compares them. The key input to the cost is "**how many rows** will this operator produce". This is called cardinality estimation.

### Selectivity and two assumptions
The fraction of rows that pass a condition is called **selectivity**. When the statistics are simple, the optimizer makes two assumptions.
- **Uniformity**: values are spread evenly. For a column with V distinct values, the selectivity of [[col = value]] is 1 ÷ V.
- **Independence**: columns are unrelated to each other. The selectivity of [[A AND B]] is the selectivity of A times the selectivity of B.

Example: a table has 10,000 rows. city has 50 values, and grade has 4 values. The estimated row count for [[city = '서울' AND grade = 'A']] is 10,000 × (1 ÷ 50) × (1 ÷ 4) = **50 rows**.

Reality differs from the assumptions. Seoul customers may be 40% of all customers (not uniform), and city and grade may move together (not independent). So PostgreSQL uses [[ANALYZE]] to collect the most common values with their fractions, and histograms, to fix the uniformity assumption. The independence assumption stays as it is by default. If needed, you can build statistics on a group of columns with [[CREATE STATISTICS]].

### Estimation errors multiply
The result row count of one join is the input of the next join. If one step is off by 10 times, the steps above inherit that error and get it wrong again. This is the most common reason for bad plans in queries with many joins. You can practice comparing estimates with actual rows in [Performance track · Statistics and row estimates](#/l/p06-statistics).

### Finding the join order
The number of join orders for n tables explodes as n grows. Even if you limit it to left-deep trees, it is n! orders. 4 tables give 24 orders, and 10 tables give about 3.63 million. In the 1970s, IBM System R solved this problem with **dynamic programming**. It finds the cheapest way for each pair of tables first, then reuses those results to find the best for 3 tables, then 4 tables, and so on.

PostgreSQL uses this method too. However, when the query joins [[geqo_threshold]] tables (default 12) or more, it does not check everything. It uses a genetic algorithm (GEQO) to find a reasonably good order.

### What the cost is made of
PostgreSQL cost combines I/O and CPU into one number. For a sequential scan with no condition:

cost = number of pages × [[seq_page_cost]] + number of rows × [[cpu_tuple_cost]]

orders has 78 pages and 9,000 rows, so 78 × 1.0 + 9,000 × 0.01 = **168**. That is exactly the number you see in EXPLAIN. The unit is not seconds. It is a relative unit where "one sequential page read = 1".

> In an interview: "The optimizer first rewrites the query with rules. Then it estimates row counts from statistics and picks the plan with the lowest cost. The main causes of bad estimates are the uniformity and independence assumptions, and the error grows as it passes through joins."
`,
      steps: [
        { say: `Look at the ingredients the optimizer has. n_distinct is the number of distinct values. status has 4 values and channel has 3.` },
        { say: `Under the uniformity assumption, the selectivity of status = value is 1 ÷ 4 = 25%. But the real distribution is heavily skewed. PostgreSQL remembers the real fraction of the most common values.` },
        { say: `Look at the estimated row count (rows=). It does not use the uniform estimate of 9,000 × 25% = 2,250. It uses the remembered fraction (about 6%) and estimates close to 543.` },
        { say: `This time there are two conditions. The optimizer multiplies the two fractions under the independence assumption. 9,000 × 6.0% × 14.8% ≈ 81. Count the real number right away and compare.`, note: `The estimate is 81 and the actual is 94. This is a fairly good match. The more strongly the two columns are tied together (for example city and zip code), the bigger this gap becomes.` },
        { say: `See predicate pushdown with your own eyes. You wrote the WHERE after the join, but in the plan, the two Filters are attached to the scans below the join.` },
        { say: `Finally, compute the cost number yourself. orders has 78 pages and 9,000 rows. 78 × 1.0 + 9,000 × 0.01 = 168. Check that it equals the second number in the EXPLAIN cost.`, note: `In cost=0.00..168.00, the first number is the cost to produce the first row, and the second is the total cost until the last row. You cannot see how the optimizer searched through the candidate plans. What you see is the one plan that won that search.` },
      ],
      problems: {
        'r10-p1': {
          prompt: `An employee table has 10,000 rows. The dept column has 20 distinct values, and the level column has 5. Using only the uniformity and independence assumptions, find the **estimated row count** of [[dept = '영업' AND level = 3]].`,
          unit: `rows`,
          hints: [`The selectivity of col = value is 1 ÷ (number of distinct values)`, `For conditions joined by AND, multiply the selectivities.`],
          explain: `The selectivity of the dept condition is 1 ÷ 20, and of the level condition is 1 ÷ 5. Multiply them under the independence assumption. 10,000 × (1 ÷ 20) × (1 ÷ 5) = 10,000 ÷ 100 = 100 rows.`,
        },
        'r10-p2': {
          prompt: `You join 5 tables. If you consider only left-deep trees, how many join orders are possible?`,
          unit: `join orders`,
          hints: [`A left-deep tree is fixed by the order in which you line up the tables.`, `The number of ways to line up 5 tables is 5!`],
          explain: `5! = 5 × 4 × 3 × 2 × 1 = 120 orders. If you also multiply by the choice of join algorithm and access method, it is far more. That is why the optimizer does not check everything. It uses dynamic programming to reuse the cheapest answer for smaller sets.`,
        },
        'r10-p3': {
          prompt: `The optimizer estimated the row count of [[a = 1 AND b = 2]] **much lower** than the real one. The statistics of a and b are accurate on their own. What is the most likely cause?`,
          choices: [`Uniformity assumption: the values are not spread evenly`, `Independence assumption: the two columns are strongly correlated`, `work_mem is too small`, `The two columns have no index`],
          explain: `If the statistics of each column are accurate, the selectivity of each single condition is right. The error is in the step that multiplies them. If the two columns move together (for example city and zip code), the product is much smaller than the real value. work_mem and the presence of an index do not change the estimated row count.`,
        },
        'r10-p4': {
          prompt: `Why is predicate pushdown almost always a win, even without computing any cost?`,
          choices: [`Because fewer rows go into the join, so the join has less work to do`, `Because the condition is turned into an index automatically`, `Because the query returns fewer result rows`, `Because the sort is no longer needed`],
          explain: `The cost of a join grows with the number of input rows. If you apply the condition first, you get the same result from less input. The query result itself does not change, so "the result has fewer rows" is wrong. A rewrite must never change the result.`,
        },
        'r10-p5': {
          prompt: `Read the statistics the optimizer uses. For the two columns channel and status of the **orders** table, get the column name (attname) and the number of distinct values (n_distinct), ordered by column name ascending.`,
          hints: [`Per-column statistics are in the pg_stats view.`, `WHERE tablename = 'orders' AND attname IN ('channel', 'status')`],
          explain: `With only the uniformity assumption, the selectivity of channel = value is 1 ÷ 3, and status = value is 1 ÷ 4. Some columns show a negative n_distinct. That means "proportional to the row count". −1 means every value is different.`,
        },
      },
      paper: { task: `An orders table has 100,000 rows, and its statistics are as follows.

| Column | Number of distinct values |
|---|---|
| status | 4 |
| channel | 5 |
| customer_id | 2,000 |

1. Using the uniformity assumption, find the selectivity and the estimated row count of status = 'refunded'.
2. Using the uniformity and independence assumptions, find the estimated row count of status = 'refunded' AND channel = 'store'.
3. Find the estimated row count of customer_id = 42.
4. If refunded is really only 2% of all rows, how many times bigger than the real number is the estimate in question 1? How does this error affect the joins above it?
5. Write all left-deep orders for joining three tables (A, B, C). How many are there?
6. If this table has 1,200 pages, what is the cost of a sequential scan with no condition? seq_page_cost = 1.0 and cpu_tuple_cost = 0.01.`, answer: `1. Selectivity 1 ÷ 4 = 0.25. Estimated rows 100,000 × 0.25 = **25,000 rows**.
2. 100,000 × (1 ÷ 4) × (1 ÷ 5) = **5,000 rows**.
3. 100,000 ÷ 2,000 = **50 rows**.
4. The real number is 100,000 × 2% = 2,000 rows, so the estimate (25,000) is **12.5 times** the real number. The optimizer believes the result is big, so it leans toward a sequential scan and a hash join. In reality there are only 2,000 rows, so an index nested loop may have been cheaper. This error is also carried and multiplied into the estimates of the joins above.
5. ABC, ACB, BAC, BCA, CAB, CBA. 3! = **6 orders**. Each one adds tables one by one from the left, like (A ⋈ B) ⋈ C.
6. 1,200 × 1.0 + 100,000 × 0.01 = 1,200 + 1,000 = **2,200**.` },
      cards: [
        { q: `What is selectivity? What is the selectivity of col = value under the uniformity assumption?`, a: `It is the fraction of rows that pass a condition. Under the uniformity assumption, it is 1 ÷ (number of distinct values).` },
        { q: `What is the optimizer's independence assumption? When is it wrong?`, a: `It assumes the selectivity of A AND B is the product of the two selectivities. If the two columns are correlated (for example city and zip code), it estimates far fewer rows than the real number.` },
        { q: `What is predicate pushdown?`, a: `It is a rewrite that moves a filter down the plan tree, as close to the table as possible. Fewer rows go into the join, so it almost always helps.` },
        { q: `Why are cardinality estimation errors especially dangerous in queries with many joins?`, a: `The result row count of one join is the input of the next join, so the error multiplies at every step. As a result, the optimizer picks the wrong join order and algorithm.` },
        { q: `How does System R search for a join order? What about PostgreSQL?`, a: `It uses dynamic programming. It finds the cheapest plan for small sets of tables first, and reuses them to build bigger sets. PostgreSQL does the same, and switches to a genetic algorithm (GEQO) when the query has geqo_threshold (default 12) or more tables.` },
      ],
    },
  },
};
