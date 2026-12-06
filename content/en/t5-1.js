export default {
  track: { id: 't5', title: `Database internals`, blurb: `Pages, the buffer pool, B+Trees, the cost of joins and sorts, the optimizer, concurrency control, logging and recovery, and distributed systems. You trace by hand how one line of SQL runs inside the database.`, goal: `Graduation goal: draw how a key is inserted into a B+Tree, calculate the I/O cost of a join algorithm, decide whether a schedule is serializable, and explain in English what ARIES does after a crash.` },
  lessons: {
    'r01-relational-algebra': {
      read: `
### The relational model: think of data only as tables
The relational model makes a simple promise. Data lives in **relations**. A relation is a set of **tuples**. A tuple is a group of **attribute** values. In SQL words, these are tables, rows and columns.

| Relational model term | SQL term | Example |
|---|---|---|
| relation | table | customers |
| tuple | row | one customer |
| attribute | column | city |
| key | primary key | customer_id |

The model does not say how data is stored. The meaning of a relation stays the same, whatever order the rows have on disk and whether or not an index exists. This is called **data independence**. It is why you do not need to rewrite queries when the storage changes.

### Relational algebra: operators that take relations and return relations
**Relational algebra** is a set of operators on relations. Every operator takes relations as input and returns a relation. So you can chain operators like building blocks.

| Symbol | Name | What it does | In SQL |
|---|---|---|---|
| σ (sigma) | selection | Keeps only the **rows** that match a condition | WHERE |
| π (pi) | projection | Keeps only the **columns** you need | SELECT list |
| ⋈ | join | Pairs up rows from two relations when the condition matches | JOIN … ON |
| × | cross product | Builds every combination | CROSS JOIN |
| ∪ | union | Combines the rows of two relations | UNION |
| − | difference | Keeps rows that are only in the first relation | EXCEPT |
| ρ (rho) | rename | Gives a new name to a relation or an attribute | AS |

The names are easy to mix up. **Selection (σ) in algebra is WHERE in SQL**. The SELECT list in SQL is projection (π) in algebra.

### One line of SQL as an algebra tree
~~~sql
SELECT c.name, o.order_id
FROM customers c JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'KR';
~~~
In algebra, this query is π name, order_id ( σ country = 'KR' ( customers ⋈ orders ) ). Read it from the inside out: join, filter, then pick the columns. When you draw it as a tree, data flows from the bottom to the top.

~~~fig
{"type":"tree","caption":"The tree as written: join first, then filter","root":{"t":"π name, order_id","c":[{"t":"σ country = 'KR'","c":[{"t":"⋈","sub":"o.customer_id = c.customer_id","c":[{"t":"customers"},{"t":"orders"}]}]}]}}
~~~

### Same result, different tree: what the optimizer does
If you move σ **below** the join, the result is the same. This is because country is a column that only customers has.

~~~fig
{"type":"tree","caption":"The equivalent tree: filter first, then join (predicate pushdown)","root":{"t":"π name, order_id","c":[{"t":"⋈","sub":"o.customer_id = c.customer_id","c":[{"t":"σ country = 'KR'","hl":true,"c":[{"t":"customers"}]},{"t":"orders"}]}]}}
~~~

The result is the same, but the amount of work is different. In this practice data, customers has 600 rows and 240 of them are KR. The first tree joins 600 customers with 9,000 orders and then filters. The second tree sends only 240 customers into the join. This rewrite is called **predicate pushdown**.

The optimizer turns the SQL into an algebra tree. Then it picks the cheapest tree among the trees that give the same result. SQL can be a declarative language that only says "what" because of these equivalence rules.

### Set or bag?
A relation in math is a **set**, so it has no duplicates. A table in SQL is a **bag** (multiset), so it allows duplicates. This is why π in SQL does not remove duplicates. To remove them, you must use [[DISTINCT]]. [[UNION]] removes duplicates like a set. [[UNION ALL]] keeps them like a bag. Removing duplicates is expensive because it needs a sort or a hash. So SQL chose the bag as the default.

> In an interview: "SQL is declarative. The database turns it into a relational algebra tree and uses equivalence rules to find a cheaper tree. A typical rule is pushing a selection below a join." If you can say these two sentences, you are ready.
`,
      steps: [
        { say: `σ (selection) filters rows. In algebra, it is σ price > 800 (products). It does not touch columns, so every column stays in the output.` },
        { say: `π (projection) picks columns. π in SQL does not remove duplicates. Before you run it, guess: how many rows will you get?`, note: `You get 600 rows, the same as the number of customers. The same country appears many times. This is because a table in SQL is a bag, not a set.` },
        { say: `If you want the set meaning of π, add DISTINCT. In mathematical relational algebra, this is the result of π country (customers).` },
        { say: `× (cross product) builds every combination. How many rows do you get from 600 customers rows times 12 categories rows? This is what happens when you forget the join condition.`, note: `600 × 12 = 7,200 rows. A join (⋈) means the same as a cross product (×) followed by a filter (σ) on the condition.` },
        { say: `Check in the execution plan that the optimizer pushes σ below the join. Look at which node the Filter line is attached to.`, note: `Filter: (country = …) is attached to the node that reads customers, not to the join node. The query has WHERE after the join, but the database filters first and then joins. This is the same whichever join method you see.` },
        { say: `− (difference) is EXCEPT. If you take "customers who have ordered" away from "all customers", you get the customers who have never ordered.`, note: `You get 75 rows. EXCEPT and UNION use set semantics, so duplicates are removed from the result.` },
      ],
      problems: {
        'r01-p1': {
          prompt: `Which SQL clause matches **selection (σ)** in relational algebra?`,
          choices: [`SELECT list`, `WHERE`, `GROUP BY`, `ORDER BY`],
          hints: [`σ filters rows, and π picks columns.`],
          explain: `σ keeps only the rows that match a condition, so it is WHERE. The most confusing choice is the SELECT list. It picks columns, so it matches projection (π) in algebra. The names look alike, but the meanings differ.`,
        },
        'r01-p2': {
          prompt: `In which case is the result **always** the same when you push σ (selection) down to one table below the join?`,
          choices: [`It is an inner join, and the condition of σ uses only columns of that one table`, `It is an inner join, and the condition of σ compares columns of the two tables with each other`, `It is a LEFT JOIN, and the condition of σ checks whether a column of the right table is NULL (finding rows with no match)`, `You can always push it down, whatever the join type and condition`],
          hints: [`Look at where the columns needed to evaluate the condition live.`, `An outer join fills unmatched rows with NULL. That NULL does not exist before the join.`],
          explain: `If the condition uses only columns of one table, filtering that table before the join keeps the same rows. A condition that compares columns of two tables can only be evaluated after the two rows meet, so you cannot push it down to one side. IS NULL after a LEFT JOIN looks for "NULL created by the join". If you apply it before the join, you get a completely different result. So "always" is wrong.`,
        },
        'r01-p3': {
          prompt: `customers has 600 rows, and 240 of them have country = 'KR'. orders has 9,000 rows. To keep it simple, assume the join compares "every pair of rows from the two tables once".

Compared with applying σ country = 'KR' **after** the join, by how many pairs does the number of compared row pairs **drop** when you apply it **before** the join?`,
          unit: `pairs`,
          hints: [`Filtering after the join: 600 × 9,000`, `Filtering first: 240 × 9,000`],
          explain: `If you filter after the join, you compare 600 × 9,000 = 5,400,000 pairs. If you filter first, you compare 240 × 9,000 = 2,160,000 pairs. The difference is 5,400,000 − 2,160,000 = 3,240,000 pairs. You get the same number from (600 − 240) × 9,000 = 360 × 9,000. The result is the same, but the work drops by 60%.`,
        },
        'r01-p4': {
          prompt: `customers has 600 rows, and country has 5 distinct values. How many result rows does [[SELECT country FROM customers]] return in SQL? How many tuples does π country (customers) have in mathematical relational algebra (set semantics)?`,
          choices: [`SQL 600 rows · algebra 5 tuples`, `SQL 5 rows · algebra 5 tuples`, `SQL 600 rows · algebra 600 tuples`, `SQL 5 rows · algebra 600 tuples`],
          explain: `SQL uses bag semantics. It does not remove duplicates, so it returns 600 rows. A relation in math is a set, so the same tuple cannot appear twice. That gives 5 tuples. Many people think SQL also gives 5 rows. To get 5 rows in SQL, you need DISTINCT.`,
        },
        'r01-p5': {
          prompt: `Write the algebra expression π city ( σ country = 'KR' ( customers ) ) in SQL with **set semantics** (no duplicates).`,
          hints: [`σ is WHERE: WHERE country = 'KR'`, `π is the SELECT list: SELECT city`, `Set semantics means you must remove duplicates: DISTINCT`],
          explain: `σ → WHERE, π → SELECT list, set semantics → DISTINCT. Without DISTINCT, you get 240 rows, one for each KR customer. If you can translate an algebra expression into SQL and SQL into an algebra expression, you can read execution plans.`,
        },
      },
      paper: { task: `Draw the query below as a relational algebra tree.

~~~sql
SELECT p.name, i.quantity
FROM order_items i JOIN products p ON p.product_id = i.product_id
WHERE p.price > 800 AND i.quantity >= 3;
~~~

1. Draw the tree in the order it was written: the two tables at the bottom, then ⋈, σ and π above them.
2. Draw the tree with σ pushed down as far as possible. Which table does each of the two conditions go to?
3. products has 36 rows, and 7 of them have price > 800. Write how the number of products rows that enter the join changes.

When you finish, compare your tree with where the Filter is attached in the execution plan of the check query below.`, answer: `**1. As written**: π name, quantity ( σ price > 800 AND quantity >= 3 ( order_items ⋈ products ) )

**2. After pushing down**: A condition joined by AND can be split in two. [[price > 800]] uses only columns of products, so it goes down to products. [[quantity >= 3]] uses only columns of order_items, so it goes down to order_items.

~~~fig
{"type":"tree","caption":"The tree with σ pushed down to both sides","root":{"t":"π name, quantity","c":[{"t":"⋈","sub":"p.product_id = i.product_id","c":[{"t":"σ quantity >= 3","hl":true,"c":[{"t":"order_items"}]},{"t":"σ price > 800","hl":true,"c":[{"t":"products"}]}]}]}}
~~~

**3.** The number of products rows that enter the join drops from 36 to 7. Only the order_items rows with quantity of 3 or more enter the join as well. The result is the same, but the join handles fewer rows.

In the execution plan, the two Filters are also attached to the nodes that read each table, not to the join node.` },
      cards: [
        { q: `What is the difference between selection (σ) and projection (π)? Which part of SQL is each?`, a: `σ filters the rows that match a condition (WHERE). π keeps only the columns you need (SELECT list). The word SELECT in SQL matches projection in algebra, not selection.` },
        { q: `What is predicate pushdown, and why do we do it?`, a: `It rewrites the algebra tree so that σ is applied before the join. The result is the same, but fewer rows enter the join, so there is less work.` },
        { q: `What is the difference between set semantics and bag semantics?`, a: `A set does not allow duplicates. A bag (multiset) does. SQL uses a bag by default, so you need DISTINCT to remove duplicates.` },
        { q: `What is data independence?`, a: `The relational model does not say how data is stored. So a query keeps working when you change the storage structure or the indexes.` },
        { q: `Why can SQL be declarative?`, a: `When a query becomes a relational algebra tree, there are many trees with the same result, and the optimizer picks a cheap one. The user only has to say "what".` },
      ],
    },
    'r02-pages-slotted': {
      read: `
### A table is a file, and a file is a line of pages
A database stores a table in a **file** on disk. It splits the file into **pages** of the same size. A PostgreSQL page is 8 kB (8,192 bytes).

The unit of disk reads and writes is a **page**, not a row. Even if you need only one row, the database reads the whole 8 kB page that holds it. So we usually count the cost of a database in "how many pages did we read".

A PostgreSQL table is a **heap file**. A heap is an "unsorted pile". A new row goes into any page that has free space. This is the physical reason why you must not trust the result order without [[ORDER BY]].

### Slotted page: a layout that grows from both ends
Rows have different lengths. The standard way to put rows of different lengths into one page is the **slotted page**.

~~~fig
{"type":"boxes","caption":"An 8 kB slotted page: the slot array grows from the front, the tuples grow from the back","rows":[{"cells":[{"t":"Header","sub":"24 B","c":"muted","w":1.1},{"t":"Slot 1","sub":"→ tuple 1","c":"accent"},{"t":"Slot 2","sub":"→ tuple 2","c":"accent"},{"t":"Slot 3","sub":"→ tuple 3","c":"accent"},{"t":"Free space","sub":"slots grow →   ← tuples grow","c":"empty","w":3.4},{"t":"Tuple 3","c":"ok","w":1.3},{"t":"Tuple 2","c":"ok","w":1.6},{"t":"Tuple 1","c":"ok","w":1.4}]}]}
~~~

- **Header**: the state of the page. It records where the free space starts and ends.
- **Slot array**: it grows **from front to back**, right after the header. A slot is a small pointer that says "the tuple starts at this byte of the page and has this length". In PostgreSQL, it is 4 bytes.
- **Tuple**: it grows **from the end of the page toward the front**.
- **Free space**: the area between the two. When the slot array and the tuples meet, the page is full.

### The address of a row: (page number, slot number)
The physical address of a row is **(page number, slot number)**. Textbooks call it a record id. PostgreSQL calls it [[ctid]]. [[(0,3)]] means slot 3 of page 0. An index points to exactly this address.

The key point is that the address is a **slot number**, not a byte position. You can move tuples inside the page to remove gaps. You only fix the pointer in the slot. The address that the outside (the index) sees stays the same. This is the freedom you get from one level of indirection.

### A small calculation: how many rows fit in one page?
In PostgreSQL, the page header is 24 bytes and a slot is 4 bytes. Suppose one tuple is 96 bytes, including the tuple header. Then one row uses 96 + 4 = 100 bytes. (8,192 − 24) ÷ 100 = 81.68, so **81 rows** fit in one page. One million rows need about 12,346 pages, or about 96 MB.

A tuple has a header too. PostgreSQL adds a 23-byte header to every row (usually 24 bytes with alignment padding). It records "which transaction created this row and which transaction deleted it". This is why a table with only two integer columns still needs more than 30 bytes per row.

### What happens when you delete and update
[[DELETE]] does not remove the tuple right away. It only marks the tuple as "deleted". The space stays as a **hole**. PostgreSQL [[UPDATE]] does not change the row in place. It **writes a new version of the tuple into a new slot** and marks the old version as expired. So an UPDATE changes the ctid of that row. VACUUM cleans up the holes and the old versions later. The rest of this story is in [DBA track · MVCC internals and VACUUM](#/l/d03-mvcc-vacuum).

> In an interview: "A row lives in the slotted-page layout of an 8 kB page, and its address is (page, slot). The slot array and the tuples grow from both ends, so the page can hold rows of different lengths. Because of the indirection of the slot, the address does not change when we move a tuple inside the page."
`,
      steps: [
        { say: `Look at the page size and the file size of the customers table. How many pages hold the 600 rows? Estimate in your head how many rows are in one page on average.`, note: `It is 8 pages. 600 ÷ 8 = 75 rows per page on average.` },
        { say: `Look at ctid, the physical address of a row. It is (page number, slot number).` },
        { say: `Open the header of page 0 with the pageinspect extension. lower is where the slot array ends. upper is where the tuples start. The space between them is free space.`, note: `lower = 24 (header) + 4 × number of slots. If lower is 360, then (360 − 24) ÷ 4 = 84 slots. Only a few dozen bytes are free, so the next row could not fit in this page and went to page 1.` },
        { say: `Look at the slot array. lp is the slot number, lp_off is the byte position where the tuple starts, and lp_len is its length. As the slot number grows, how does lp_off change?`, note: `The tuple of slot 1 is near the very end of the page. The later the slot, the smaller lp_off is. This means tuples grow from the end toward the front. You can also see that the length (lp_len) differs from row to row.` },
        { say: `See that UPDATE does not change a row in place. Update account 1 in accounts and look at what happens to ctid.`, note: `Only the ctid of account 1 changed, to a slot number larger than the other accounts (if this is your first run, (0,1) → (0,5)). The new version was written to a new slot.` },
        { say: `Open the page and check that the old version is still there. If t_xmax is not 0, the version is expired. t_ctid points to the address of the new version.`, note: `The old version is still in slot 1. SELECT does not show it, but it takes up space. The space can be reused only after VACUUM passes.` },
      ],
      problems: {
        'r02-p1': {
          prompt: `This is for PostgreSQL: the page is 8,192 bytes, the page header is 24 bytes, and one slot is 4 bytes. One tuple is **196 bytes**, including the tuple header. At most how many **rows** fit in one page?`,
          unit: `rows`,
          hints: [`One row = tuple + 4-byte slot`, `Usable space = 8,192 − 24`],
          explain: `One row uses 196 (tuple) + 4 (slot) = 200 bytes. The usable space is 8,192 − 24 = 8,168 bytes. 8,168 ÷ 200 = 40.84, so 40 rows fit. Check: 40 × 200 = 8,000 fits, and 41 × 200 = 8,200 is more than 8,168.`,
        },
        'r02-p2': {
          prompt: `The header of a page shows [[lower = 224]] and [[upper = 6192]]. The page header is 24 bytes and a slot is 4 bytes. **How many slots** does this page have?`,
          unit: `slots`,
          hints: [`lower = header + size of the slot array`],
          explain: `lower is where the slot array ends. The slot array is 224 − 24 = 200 bytes, and 200 ÷ 4 = 50 slots. For reference, the free space is upper − lower = 6,192 − 224 = 5,968 bytes.`,
        },
        'r02-p3': {
          prompt: `Why is the address of a row (record id, ctid in PostgreSQL) a **slot number** and not a byte position inside the page?`,
          choices: [`Because you can move tuples inside the page to remove gaps and only fix the slot pointer, so the address the outside sees does not change`, `Because a slot number is a smaller number than a byte position, so it saves a lot of disk space`, `Because reading in slot number order returns the rows sorted by primary key`, `Because you need slots to store one row across several pages`],
          explain: `A slot is an indirection. An index remembers only (page, slot), and the slot tells where the tuple really is. So cleaning up inside a page does not affect the index. "Sorted by primary key" is wrong. A heap file has no order, and a slot number is just the order in which rows arrived in that page.`,
        },
        'r02-p4': {
          prompt: `What happens in the page when you UPDATE one row in PostgreSQL?`,
          choices: [`It overwrites the tuple in the same slot in place. The ctid does not change`, `It writes a new version of the tuple into a new slot and marks the old version as expired. The ctid of that row changes`, `It deletes the old tuple at once and moves the tuples behind it forward to fill the gap`, `It rewrites the whole table into a new file`],
          explain: `PostgreSQL keeps the old version and writes the new version separately. This is because another transaction may still be reading the old version (MVCC). Overwriting in place is what MySQL InnoDB and Oracle do. They keep the old value separately in an undo area. This does not apply to PostgreSQL.`,
        },
        'r02-p5': {
          prompt: `Open **page 0 of the customers table** with pageinspect. Return the number of slots (slots) and the number of free bytes (free_bytes = upper − lower) in **one row**.`,
          hints: [`Header: page_header(get_raw_page('customers', 0)) has lower and upper.`, `Slots: heap_page_items(get_raw_page('customers', 0)) returns one row per slot. You can count it with count(*), or calculate it with (lower - 24) / 4.`],
          explain: `The slot array runs from the end of the header (24 bytes) to lower, so (lower − 24) ÷ 4 is the number of slots. If you count the rows of heap_page_items, you get the same value. If the free space is smaller than one row, the page is full.`,
        },
      },
      paper: { task: `Draw one 8 kB page as a big rectangle. The end of the page is byte 8,192. The header is 24 bytes and a slot is 4 bytes. To keep it simple, assume there is no alignment padding.

1. Mark the header, the slot array, the free space and the tuple area. Draw arrows for the directions in which the slot array and the tuples grow.
2. You insert tuple A (120 bytes), B (80 bytes) and C (200 bytes) in this order. Calculate and write the byte position where each tuple starts, lower, upper and the size of the free space.
3. Draw the page after you DELETE B. Why does the address (slot number) of C not change? Write it in one sentence.`, answer: `**2. Calculation**: You fill the tuples from the end.
- A: starts at 8,192 − 120 = **8,072**
- B: starts at 8,072 − 80 = **7,992**
- C: starts at 7,992 − 200 = **7,792**
- lower = 24 + 3 × 4 = **36** (3 slots)
- upper = **7,792** (the start of the frontmost tuple)
- free space = 7,792 − 36 = **7,756 bytes**

~~~fig
{"type":"boxes","caption":"After inserting A, B and C (top) and after deleting B (bottom)","rows":[{"label":"After insert","cells":[{"t":"Header","sub":"0–23","c":"muted","w":1.1},{"t":"Slot 1","sub":"→ 8072","c":"accent"},{"t":"Slot 2","sub":"→ 7992","c":"accent"},{"t":"Slot 3","sub":"→ 7792","c":"accent"},{"t":"Free space","sub":"7,756 B","c":"empty","w":2.6},{"t":"C","sub":"200 B","c":"ok","w":1.6},{"t":"B","sub":"80 B","c":"ok"},{"t":"A","sub":"120 B","c":"ok","w":1.2}]},{"label":"After deleting B","cells":[{"t":"Header","sub":"0–23","c":"muted","w":1.1},{"t":"Slot 1","sub":"→ 8072","c":"accent"},{"t":"Slot 2","sub":"dead slot","c":"bad"},{"t":"Slot 3","sub":"→ 7792","c":"accent"},{"t":"Free space","sub":"7,756 B","c":"empty","w":2.6},{"t":"C","sub":"200 B","c":"ok","w":1.6},{"t":"Hole","sub":"80 B","c":"bad"},{"t":"A","sub":"120 B","c":"ok","w":1.2}]}]}
~~~

**3.** The place of B stays as an 80-byte hole, and slot 2 becomes a dead slot. The address of C is still (this page, slot 3). Even if you compact the page later and move C toward the back, **only the position that slot 3 points to changes, and the slot number stays the same**.` },
      cards: [
        { q: `What is the unit in which a database reads and writes the disk, and how big is it in PostgreSQL?`, a: `It is a page. The default size in PostgreSQL is 8 kB (8,192 bytes). Even if you need only one row, the database reads the whole page that holds it.` },
        { q: `How would you explain the structure of a slotted page?`, a: `After the header, the slot array grows from front to back, and the tuples grow from the end of the page toward the front. A slot holds the start position and the length of a tuple. When the two meet, the page is full.` },
        { q: `What does a ctid (record id) consist of?`, a: `It is (page number, slot number). It is the physical address of a row, and an index points to this address.` },
        { q: `Why does a row address use a slot number instead of a byte position?`, a: `Because of indirection. You can move tuples inside the page to remove gaps and only fix the slot pointer. The address outside stays the same.` },
        { q: `Why does the ctid change when you UPDATE in PostgreSQL?`, a: `Because PostgreSQL does not change the row in place. It writes a new version of the tuple into a new slot. The old version stays, only marked as expired, and VACUUM cleans it up later.` },
      ],
    },
    'r03-row-vs-column': {
      read: `
### Two ways to lay the same table down
There are two main ways to write a table to disk.

- **Row store (NSM: N-ary Storage Model)**: It stores all columns of one row together. The order is all of row 1, all of row 2, and so on.
- **Column store (DSM: Decomposition Storage Model)**: It stores all values of one column together. The order is all of id, all of status, all of amount, and so on.

~~~fig
{"type":"boxes","caption":"The order in which the same 3-row table sits on disk","rows":[{"label":"Row store","cells":[{"t":"1, completed, 30.00","sub":"row 1","c":"accent"},{"t":"2, cancelled, 12.50","sub":"row 2","c":"accent"},{"t":"3, completed, 8.00","sub":"row 3","c":"accent"}]},{"label":"Column store","cells":[{"t":"1, 2, 3","sub":"id column","c":"ok"},{"t":"completed, cancelled, completed","sub":"status column","c":"ok","w":2.2},{"t":"30.00, 12.50, 8.00","sub":"amount column","c":"ok","w":1.4}]}]}
~~~

### Which one is better for which job?
| | OLTP (transaction processing) | OLAP (analytics) |
|---|---|---|
| Typical query | Read one order, update one order | Total sales for one year |
| Rows touched | A few | Millions |
| Columns touched | Almost all | A few |
| Better storage | Row store | Column store |

A row store is good at handling **one whole row**. To read or insert one order, you need only one page. In a column store, the same job touches as many places as there are columns.

A column store is good at reading **a few columns in full**. An analytic query usually uses only two or three columns. A row store also reads the columns you do not need.

### A small calculation
Say an orders table has 1 million rows. One row is 100 bytes, and the amount column is 8 bytes of that. When you run [[SELECT sum(amount)]]:
- Row store: it reads 1 million × 100 bytes = **100 MB**.
- Column store: it reads only 1 million × 8 bytes = **8 MB**.

The amount read differs by 12.5 times. With compression, the gap gets even wider.

### Why a column store compresses well
Values of the same column have the same type, and similar values repeat. So they shrink well.

| Technique | Method | Fits which column |
|---|---|---|
| dictionary encoding | Replace values with small numbers and keep a separate dictionary | Strings with few distinct values (status, country) |
| run-length encoding | When the same value repeats, write (value, count) | A sorted column, or a column with long repeats |
| bit-packing | Use only the bits that the value range needs | Integers with a narrow range |

For example, if status has only 4 distinct values, 2 bits per value are enough. You replace the 9-byte word completed with a 2-bit number. And if you sort by status, "completed appears 7,625 times" shrinks to one pair.

### The middle way, and PostgreSQL
There is also a mixed method called **PAX**. It splits the rows into big groups (row groups). Inside a group, it stores the values column by column. Parquet and ORC files use this method.

PostgreSQL is a **row store**. One tuple in a heap table holds all columns of that row. Compression applies only to big values, when a row is larger than about 2 kB, through a mechanism called **TOAST**. So column-store engines (ClickHouse, DuckDB, Snowflake, BigQuery and so on) are much faster for large analytics. On the other hand, those engines are weak at updating single rows often.

> In an interview: "A row store fits OLTP, which does many row-level reads and writes. A column store fits OLAP, which scans a few columns in bulk. A column store reads only the columns it needs, and values of the same type sit together, so they compress well."
`,
      steps: [
        { say: `PostgreSQL is a row store. Look at how many bytes one row of orders has on average, and how many bytes of that are the shipping_fee column.`, note: `One row is about 60 bytes, and shipping_fee is about 4 bytes. Even if you only want the sum of this column, a row store must read the other bytes too.` },
        { say: `Check that it really reads like that. The number on the Buffers line is the number of pages read. Compare it with the total number of pages of the table in the second result below.`, note: `Even for the sum of one column, Seq Scan read all pages of the table (78 pages). In a column store, a few pages that hold only shipping_fee values would have been enough.` },
        { say: `How many distinct values does the status column have? A column with few distinct values fits dictionary encoding well.`, note: `It has only 4. In a column store, you could replace each value with a 2-bit number.` },
        { say: `Run-length encoding shrinks a stretch of the same value (a run) into one (value, count) pair. Count the runs of status when the rows are sorted by order number. A new run starts wherever the value differs from the previous row.`, note: `The 9,000 values become more than 2,000 runs. If you stored the rows sorted by status, there would be only 4 runs. This is why column-store engines want to store data sorted.` },
        { say: `Look at the compression PostgreSQL does too. TOAST compresses big values automatically. Store a repeated string of 18,000 bytes, and compare the original size with the size it really takes.`, note: `The value repeats a lot, so it shrank to a very small size. But this shrinks one big value on its own. It is different from a column store, which packs the values of a whole column together.` },
      ],
      problems: {
        'r03-p1': {
          prompt: `A table has 20 million rows, and one row is 120 bytes on average. An analytic query reads only one 4-byte column and one 8-byte column. Assume there is no compression. The column store reads **what fraction** of the bytes that the row store reads? (Example: if it is one fifth, answer 5.)`,
          unit: `times smaller`,
          hints: [`Row store: 120 bytes per row`, `Column store: 4 + 8 bytes per row`],
          explain: `A row store reads all 120 bytes of each row. A column store reads only the two columns it needs, 4 + 8 = 12 bytes per row. 120 ÷ 12 = 10, so it is one tenth. The number of rows (20 million) multiplies both sides in the same way, so it does not affect the ratio. It is 2.4 GB against 240 MB.`,
        },
        'r03-p2': {
          prompt: `The values of a column are stored in this order: A A A A B B A A A C C C C C (14 values). If you apply run-length encoding, **how many (value, count) pairs** do you get?`,
          unit: `pairs`,
          hints: [`Count the stretches where the same value "continues". The A values that are apart count separately.`],
          explain: `If you cut where the value changes, you get four pairs: (A,4) (B,2) (A,3) (C,5). The counts add up: 4 + 2 + 3 + 5 = 14. Note that A appears in two separate stretches. If the values were sorted, you would get three pairs, (A,7) (B,2) (C,5), which is even smaller.`,
        },
        'r03-p3': {
          prompt: `Which of the following jobs is **worse** for a column store than for a row store?`,
          choices: [`Computing the sum and the average of 2 columns in a table of 100 million rows`, `Finding one order by its order number, showing all its columns, and updating the status of that order`, `Compressing a string column that has only 5 distinct values`, `Aggregating the sales of a given period by month`],
          explain: `Reading and updating all columns of one row needs one page in a row store. In a column store, you have to touch scattered places, one for each column. The other three jobs scan a few columns in bulk or compress them, so a column store is better.`,
        },
        'r03-p4': {
          prompt: `Which column gets the biggest benefit from dictionary encoding?`,
          choices: [`An order number (order_id) that is different in every row`, `A country code (country) with only 5 distinct values`, `A long memo (memo) with different content in every row`, `A sensor reading with different digits after the decimal point`],
          explain: `Dictionary encoding replaces values with small numbers and keeps one "number → original value" dictionary. With 5 distinct values, the dictionary has 5 lines and one value needs only 3 bits. For a column where every value is different, the dictionary becomes as big as the original, so you gain nothing. An order number is an integer, so it may seem to shrink well. But that job belongs to bit-packing or delta encoding, not to a dictionary.`,
        },
        'r03-p5': {
          prompt: `Put orders in **order_id order**. Count how many runs (runs) of the same value the **channel** column has. A new run starts wherever the value differs from the previous row. The first row also starts a run.`,
          hints: [`Get the previous row's value with lag(channel) OVER (ORDER BY order_id).`, `The first row has no previous row, so it gets NULL. To count it as "different" from NULL too, use IS DISTINCT FROM.`, `Wrap it in a subquery, then count(*) FILTER (WHERE channel IS DISTINCT FROM prev)`],
          explain: `The number of runs is the number of pairs left after run-length encoding. channel has only 3 distinct values, but when the rows are ordered by order number, the value changes often, so there are thousands of runs. If you store the same column sorted by channel, there are only 3 runs. The sort order decides the compression ratio.`,
        },
      },
      paper: { task: `Write the table below on paper.

| id | status | amount |
|---|---|---|
| 1 | paid | 30 |
| 2 | paid | 12 |
| 3 | refunded | 8 |
| 4 | paid | 45 |
| 5 | paid | 20 |
| 6 | cancelled | 15 |

1. Write the order in which the values sit on disk in a row store, in one line.
2. Write it again for a column store.
3. Apply dictionary encoding to the status column. Build the dictionary (value → number) and write the column after replacing values with numbers. How many bits does one value need?
4. Apply run-length encoding to that column of numbers. How many pairs do you get?
5. Sort by status and apply run-length encoding again. How many pairs do you get now?`, answer: `1. **Row store**: 1 paid 30 · 2 paid 12 · 3 refunded 8 · 4 paid 45 · 5 paid 20 · 6 cancelled 15
2. **Column store**: 1 2 3 4 5 6 · paid paid refunded paid paid cancelled · 30 12 8 45 20 15
3. **Dictionary**: paid → 0, refunded → 1, cancelled → 2. The column of numbers is 0 0 1 0 0 2. To tell 3 values apart, one value needs **2 bits** (1 bit can only tell 2 values apart).
4. **Run-length encoding**: (0,2) (1,1) (0,2) (2,1) → **4 pairs**
5. After sorting, it is 0 0 0 0 1 2, and (0,4) (1,1) (2,1) → **3 pairs**.

Even if the rows grow to 6 million, if status has 3 distinct values and the data is sorted, there are still only 3 pairs. This is why a column store uses "sorting + dictionary + run-length" together.` },
      cards: [
        { q: `What is the difference between a row store (NSM) and a column store (DSM)?`, a: `A row store stores all columns of one row together. A column store stores all values of one column together.` },
        { q: `Give two reasons why a column store is better for OLAP queries.`, a: `It reads only the columns it needs, so I/O drops. And similar values of the same type sit together, so compression works well.` },
        { q: `Which kind of column fits dictionary encoding, and which fits run-length encoding?`, a: `Dictionary encoding fits a column with few distinct values. Run-length encoding fits a column where the same value repeats for a long stretch (a sorted column).` },
        { q: `Is PostgreSQL a row store or a column store? How does it compress?`, a: `It is a row store. One tuple holds all columns of the row. Only big values are compressed, or moved out of the row, by TOAST.` },
        { q: `What is the PAX method? Which file formats use it?`, a: `It is a hybrid method. It splits rows into big groups (row groups) and stores values column by column inside each group. Parquet and ORC use it.` },
      ],
    },
    'r04-buffer-pool': {
      read: `
### The disk is slow and memory is small
Pages live on disk, but the disk is much slower than memory. So the database keeps frequently used pages in memory and reads and writes them there. This memory area is the **buffer pool**. In PostgreSQL, the [[shared_buffers]] setting is its size.

### Components
The buffer pool is an array of **frames**. A frame is a slot that holds one page. Three more pieces of information go with it.

- **Page table**: a hash table that answers "which frame holds page number N?".
- **Pin count**: the number of jobs that are using this page right now. If it is not 0, you cannot evict the page.
- **Dirty flag**: a mark that says the page was changed in memory but not yet written to disk. You must write it to disk before you evict it.

~~~fig
{"type":"boxes","caption":"A buffer pool with 4 frames. P7 is in use (pin 1), so it cannot be evicted. P2 is dirty, so it must be written to disk before eviction","rows":[{"label":"Page table","cells":[{"t":"P7 → frame 0"},{"t":"P2 → frame 1"},{"t":"P9 → frame 2"},{"t":"—","c":"empty"}]},{"label":"Frames","cells":[{"t":"P7","sub":"pin 1 · clean","c":"accent"},{"t":"P2","sub":"pin 0 · dirty","c":"warn"},{"t":"P9","sub":"pin 0 · clean","c":"ok"},{"t":"Free frame","c":"empty"}]}]}
~~~

When a query asks for a page, this is what happens.
1. Look up the page table. If the page is there, it is a **hit**: raise the pin count and use the page at once.
2. If not, it is a **miss**: look for a free frame. If there is none, pick a **victim** and evict it.
3. If the victim is dirty, write it to disk first.
4. Read the page you want from disk into that frame, and update the page table.

### Whom to evict: replacement policies
- **LRU (Least Recently Used)**: It evicts the page that was not used for the longest time. It costs a lot, because you must update the order every time a page is used.
- **Clock**: It approximates LRU cheaply. You place the frames in a circle and give each frame a **reference bit**. When a page is used, you set its bit to 1. The clock hand moves around. If the bit is 1, the hand sets it to 0 and moves on (a second chance). If the bit is 0, the hand evicts that page.

A small example: three frames hold A, B and C. The reference bits are A=1, B=0 and C=1, and the hand points to A. You need a new page D. The hand sets the bit of A from 1 to 0 and moves on. The bit of B is 0, so it **evicts B** and puts D in its place.

PostgreSQL uses **clock-sweep**, a variant of Clock. Instead of one bit, it keeps a **usage count** from 0 to 5. It raises the count on each use and lowers it by 1 each time the hand passes. A page whose count reaches 0 is the victim. The more often a page is used, the longer it survives.

### Sequential flooding
A query that reads a big table from start to end fills the buffer pool with pages that were just read and will never be used again. A plain LRU sees these pages as the most recently used, and evicts the pages that were used often. This is sequential flooding. The remedies are **LRU-K**, which looks at the last K use times, policies that count uses, and a small buffer used only for big sequential reads. PostgreSQL also reuses only a small ring-shaped buffer when it reads a big table sequentially.

### Why not leave it to the OS?
The operating system has a file cache too. But the database knows things the OS does not. It knows which pages will be needed again soon. It also knows **when it is safe to write a dirty page to disk**, because you must not write it before the log. This is covered in [DBA track · WAL and crash recovery](#/l/d05-wal-recovery). So the database manages its own buffer pool. Note that PostgreSQL uses its own buffer pool but also goes through the OS cache when it reads and writes files. How to read the buffer pool from operational metrics is in [DBA track · Monitoring and diagnosing failures](#/l/d08-monitoring).

> In an interview: "The buffer pool caches disk pages in memory frames. It finds a page through the page table. Among the pages with pin count 0, it picks a victim with a replacement policy (LRU, Clock). If the victim is dirty, it writes the page to disk and then evicts it."
`,
      steps: [
        { say: `Look at the size of the buffer pool. pg_buffercache is a view that shows one row per frame. Check that shared_buffers divided by 8 kB equals the number of frames.`, note: `128 MB ÷ 8 kB = 16,384 frames. This practice database is small, so most frames are empty.` },
        { say: `See how many pages of each table are in the buffer pool. This asks the question the page table answers ("which frame holds this page?") the other way round.` },
        { say: `Look at the distribution of the usage count that clock-sweep uses. It is a value from 0 to 5. The more often a page was used, the bigger it is. NULL is an empty frame.`, note: `Each time the hand goes around once, the value drops by 1. A page that reaches 0 becomes a candidate for eviction. A page with 5 survives five rounds.` },
        { say: `Look at hits and misses. On the Buffers line, shared hit is the number of pages found directly in the buffer pool. If there is a read, it is the number of pages read from disk.`, note: `This practice database is smaller than the whole buffer pool, so the pages are already in memory. That is why you see only hits and no read. On a real server, if read is large, that query is reading the disk.` },
        { say: `Look at the dirty flag. If you change one row of accounts, that page is changed only in memory.`, note: `The page of accounts is dirty. The commit is done, but the data file still has the old content. It is still safe because the change was written to the log (WAL) first.` },
        { say: `CHECKPOINT is a command that writes all dirty pages to disk. Run it and see what happens to the number of dirty pages.`, note: `The dirty count became 0. The pages are still in the buffer pool, but now their content is the same as on disk (clean). You do not need to write them again when you evict them.` },
      ],
      problems: {
        'r04-p1': {
          prompt: `Four frames sit in a circle. In the order the clock hand moves, they hold pages A, B, C and D. The reference bits are A=1, B=1, C=0 and D=1, and the hand points to A. All pin counts are 0. A new page is needed. **How many frames** does the hand look at until the Clock algorithm picks a victim? (Count the victim frame too.)`,
          unit: `frames`,
          hints: [`If the bit is 1, set it to 0 and go to the next frame.`, `Stop at the first frame whose bit is 0.`],
          explain: `A: the bit is 1, so the hand sets it to 0 and moves on (1st frame). B: the bit is 1, so the hand sets it to 0 and moves on (2nd frame). C: the bit is 0, so it is the victim (3rd frame). So the hand looks at 3 frames and evicts C. It does not look at D. After this, the bits are A=0, B=0 and D=1.`,
        },
        'r04-p2': {
          prompt: `A buffer pool with 3 frames is empty. You request the pages in the order 1, 2, 3, 1, 4, 2. With the **LRU** policy, how many **misses** (cases where you must read from disk) are there in total?`,
          unit: `misses`,
          hints: [`For each request, write down the "least recently used first" order and follow it.`, `When a hit happens, that page becomes the most recent one.`],
          explain: `1, 2 and 3 are new, so they are 3 misses and the buffer pool fills up. 1 is already there, so it is a hit, and the least-recently-used order is now 2, 3, 1. 4 is a miss and evicts the oldest page, 2 (the order becomes 3, 1, 4). 2 was just evicted, so it is a miss and evicts 3. The total is 3 + 1 + 1 = 5 misses and 1 hit.`,
        },
        'r04-p3': {
          prompt: `The buffer pool is full and you must read a new page. Which of the following pages **cannot be evicted**?`,
          choices: [`A page with pin count 0 that is dirty`, `A page with pin count 2`, `A page with pin count 0 that is clean`, `A page with pin count 0 that a sequential scan just read and passed`],
          explain: `A pin count that is not 0 means someone is using the page right now, so you must not evict it. A dirty page is not a page that "cannot be evicted". It is a page you "write to disk first and then evict". It only takes more time.`,
        },
        'r04-p4': {
          prompt: `Why is sequential flooding a problem in a plain LRU buffer pool?`,
          choices: [`A sequential scan of a big table fills the buffer pool with pages that will not be used again and pushes out the pages that were used often`, `A sequential scan ends while it still holds pins on the pages, so the buffer pool stays full forever`, `A sequential scan makes all the pages it reads dirty, so disk writes explode`, `A sequential scan does not go through the buffer pool, so it gets no benefit from the cache`],
          explain: `LRU assumes that "what was used recently will be used again soon". The pages a sequential scan read were used recently, but they will not be used again, so the assumption breaks. A scan that only reads does not make pages dirty. It also holds a pin only while it reads, and then releases it.`,
        },
        'r04-p5': {
          prompt: `Which statement about the buffer replacement method of PostgreSQL is correct?`,
          choices: [`It is exact LRU. It records the last use time of every page and evicts the oldest one`, `It is clock-sweep. Each frame has a usage count from 0 to 5. The hand lowers it by 1 as it passes, and evicts a page whose count is 0`, `It is FIFO. It evicts the page that was read first`, `It is random. It evicts any page whose pin count is 0`],
          explain: `PostgreSQL uses clock-sweep, a variant of Clock. Instead of one reference bit, it uses a usage count that goes up to 5, so pages that are used often stay longer. Exact LRU must update a shared list every time a page is used. That becomes a bottleneck when many connections are active, so PostgreSQL does not use it.`,
        },
      },
      paper: { task: `A buffer pool with 3 frames is empty. The page request order is **A, B, C, A, D, B, E, A**.

1. Trace it with **LRU**. For each request, write hit / miss, the evicted page and the content of the buffer pool (oldest → most recent) in a table. How many misses are there in total?
2. Trace the same order with **Clock** again. The rules are as follows.
  - If there is a free frame, you fill the first free frame (the hand does not move).
  - The reference bit of a newly loaded page and of a page that got a hit is 1.
  - The hand starts at frame 0. After you pick a victim, the hand points to the next frame.
3. Compare the number of misses of the two policies, and find the request where Clock made a different choice from LRU.`, answer: `**1. LRU** — 7 misses, 1 hit

| Request | Result | Evicted | Buffer pool (oldest → most recent) |
|---|---|---|---|
| A | miss | | A |
| B | miss | | A B |
| C | miss | | A B C |
| A | hit | | B C A |
| D | miss | B | C A D |
| B | miss | C | A D B |
| E | miss | A | D B E |
| A | miss | D | B E A |

**2. Clock** — 6 misses, 2 hits. The numbers in parentheses are the reference bits.

| Request | Result | What the hand did | Frame 0 · 1 · 2 | Next hand |
|---|---|---|---|---|
| A | miss | Put in free frame 0 | A(1) · empty · empty | 0 |
| B | miss | Put in free frame 1 | A(1) · B(1) · empty | 0 |
| C | miss | Put in free frame 2 | A(1) · B(1) · C(1) | 0 |
| A | hit | The bit is already 1 | A(1) · B(1) · C(1) | 0 |
| D | miss | Set A, B, C from 1 to 0 in turn. Back at A: it is 0, so evict | D(1) · B(0) · C(0) | 1 |
| B | hit | Set the bit of B to 1 | D(1) · B(1) · C(0) | 1 |
| E | miss | Set B from 1 to 0. C: it is 0, so evict | D(1) · B(0) · E(1) | 0 |
| A | miss | Set D from 1 to 0. B: it is 0, so evict | D(0) · A(1) · E(1) | 2 |

**3.** The two policies split at the fifth request (D). LRU evicted B, which was not used for the longest time. In Clock, all three bits were 1, so the hand went around once and evicted **A, which was just used**. Clock remembers "was it used recently?" with only one bit, so it cannot tell which page is more recent. This time, by luck, B stayed in memory and that gave one more hit. With another request order, the result could be the opposite. Clock is an **approximation** of LRU, not the same thing.` },
      cards: [
        { q: `What is a buffer pool?`, a: `It is a memory area that caches disk pages. It is an array of frames, and each frame holds one page. The page table tells which page is in which frame.` },
        { q: `What do the pin count and the dirty flag mean?`, a: `The pin count is the number of jobs using the page now. If it is not 0, you cannot evict the page. The dirty flag says the page was changed in memory but not yet written to disk. You must write it before eviction.` },
        { q: `How does the Clock replacement policy work?`, a: `You place the frames in a circle and give each a reference bit. As the hand moves, if the bit is 1 it sets it to 0 and moves on. If the bit is 0, it evicts that page. It is a cheap approximation of LRU.` },
        { q: `What is sequential flooding?`, a: `A big sequential scan fills the buffer pool with pages that will not be used again, and pushes out the pages that were used often. LRU-K, policies based on use counts, and a buffer used only for sequential reads prevent it.` },
        { q: `What is the buffer replacement policy of PostgreSQL?`, a: `It is clock-sweep. Each frame has a usage count from 0 to 5. The hand lowers it by 1 each time it passes, and evicts a page whose count reaches 0.` },
      ],
    },
    'r05-hash-tables': {
      read: `
### Finding a value in one step from its key
A hash table is a data structure that finds the place of a value **in one step on average**, when you give it a key. It has two ingredients.

- **Hash function**: It turns a key into a big integer. The same key must always give the same number. Different keys must spread out evenly.
- **Collision handling**: The rule for when different keys go to the same slot.

The slot is usually "the hash value modulo the number of buckets". With 8 buckets, the lowest 3 bits of the hash value are the slot number.

### Static hashing: a table of fixed size
**Chaining**: You attach a list to each bucket, and hang every key that lands in the same slot on it.

**Linear probing**: If the slot is taken, you look at the **next cell**. You keep going until you find an empty cell. When you search, you follow the same path. If you reach an empty cell, you answer "not found".

A small example: there are 8 cells (0 to 7), and the slot is the key modulo 8. You insert keys 10, 18, 3 and 26 in this order.
- 10 → cell 2 (empty)
- 18 → cell 2 is taken, so cell 3
- 3 → cell 3 is taken, so cell 4
- 26 → cells 2, 3 and 4 are all taken, so cell 5

~~~fig
{"type":"boxes","caption":"Linear probing: after inserting 10, 18, 3 and 26. 18, 3 and 26 were pushed away from their home slots","rows":[{"label":"Cell number","cells":[{"t":"0","c":"muted"},{"t":"1","c":"muted"},{"t":"2","c":"muted"},{"t":"3","c":"muted"},{"t":"4","c":"muted"},{"t":"5","c":"muted"},{"t":"6","c":"muted"},{"t":"7","c":"muted"}]},{"label":"Stored key","cells":[{"t":"","c":"empty"},{"t":"","c":"empty"},{"t":"10","sub":"home slot","c":"ok"},{"t":"18","sub":"home 2","c":"warn"},{"t":"3","sub":"home 3","c":"warn"},{"t":"26","sub":"home 2","c":"warn"},{"t":"","c":"empty"},{"t":"","c":"empty"}]}]}
~~~

Key 3 has home slot 3, but it sits in cell 4. Once keys start to clump, the clump keeps growing. This is the weak point of linear probing (clustering). Still, it reads neighboring cells in memory one after another, so it is very fast in practice. There is also **cuckoo hashing**. It uses two hash functions and two possible slots.

The problem of static hashing is that when the table gets full, you must make a bigger table and **insert everything again** (rehash).

### Dynamic hashing: a table that grows little by little
**Extendible hashing** splits **only** the bucket that overflowed.
- A **directory** looks at some low bits of the hash value and points to a bucket. The number of bits it looks at is the **global depth**.
- Each bucket has a **local depth**. It is the number of bits that all keys in that bucket share.

~~~fig
{"type":"boxes","caption":"Extendible hashing: global depth 2. Bucket A has local depth 1, so two directory entries point to it together","rows":[{"label":"Directory","cells":[{"t":"00","sub":"→ bucket A"},{"t":"01","sub":"→ bucket B"},{"t":"10","sub":"→ bucket A"},{"t":"11","sub":"→ bucket C"}]},{"label":"Buckets","cells":[{"t":"A: 4, 12, 6","sub":"local depth 1 (last bit 0)","c":"accent","w":2},{"t":"B: 5, 9","sub":"local depth 2 (01)","c":"ok"},{"t":"C: 3, 7","sub":"local depth 2 (11)","c":"ok"}]}]}
~~~

If bucket A overflows, you split only A into two and raise its local depth to 2. The directory stays the same. Now the entry 00 and the entry 10 simply point to different buckets. On the other hand, suppose bucket B overflows, and its local depth already equals the global depth. You need one more bit to tell the keys apart, so you **double the directory** (to 8 entries). In both cases, you do not touch the keys in other buckets.

**Linear hashing** has no directory. It splits buckets one by one, in a fixed order. The hash index of PostgreSQL belongs to this family.

### Where does a database use hash tables?
- **Hash join**: You build a hash table from the smaller table, and probe it with each row of the bigger table.
- **Hash aggregate**: You create a slot for each group of GROUP BY and accumulate the totals there.
- **Hash index**, and the page table of the buffer pool.

### Hash and B+Tree
A hash table answers an [[=]] search in O(1) on average. But the hash function scatters the order of keys, so **you cannot use it for range scans and sorting**. A B+Tree is O(log n), but it helps with [[=]], [[<]], [[BETWEEN]] and [[ORDER BY]]. That is why the default index is a B+Tree. A hash is mostly used as a structure that is built briefly while a query runs. You can build a B+Tree index yourself in [Performance track · B-tree index](#/l/p02-btree-index).

> In an interview: "A hash table finds a key in O(1) on average for equality. It handles collisions with chaining or linear probing. When the size changes, it uses a dynamic method such as extendible hashing, which splits one bucket at a time. It has no order, so it cannot do range scans."
`,
      steps: [
        { say: `Call the hash function yourself. This is the hash function PostgreSQL uses for integers. See how keys that sit next to each other, like 1, 2 and 3, spread out.`, note: `Neighboring keys become completely different numbers. Because the hash scatters the order like this, you cannot do range scans with a hash.` },
        { say: `With 8 buckets, the lowest 3 bits of the hash value are the bucket number. See which bucket each of 8 customers goes to. Keys that land in the same bucket are a collision.`, note: `Customer 1 and customer 2 went to the same bucket. Collisions are common even with 8 keys and 8 buckets. That is why you must have a collision rule.` },
        { say: `If you put all 600 customers into 8 buckets, will they spread evenly? With a good hash function, each bucket should be near 600 ÷ 8 = 75 customers.` },
        { say: `Create a hash index and see how it is used in an equality search and in a range scan. To make the difference clear, turn off the sequential scan for a moment.`, note: `The plan of the equality search shows idx_customers_city_hash. The range scan is a Seq Scan even though we turned sequential scans off. A hash index has no order, so you cannot use it for a range condition at all.` },
        { say: `Look at a hash join. Turn off the other join methods for a moment, so that the planner picks a hash join. It builds a hash table from the table under the Hash node, and probes it with the rows of the other table.`, note: `Under the Hash node there is the smaller table (customers, 600 rows). You build the hash table from the smaller side because it uses less memory. The comparison of join methods continues in [Performance track · Join algorithms](#/l/p05-join-algorithms).` },
      ],
      problems: {
        'r05-p1': {
          prompt: `You use linear probing in a hash table with 10 cells (0 to 9). The slot is the key modulo 10. You insert keys 23, 33, 14 and 43 in this order. **Which cell** does 43 go into?`,
          unit: `cell`,
          hints: [`First write down the home slot (the remainder) of each key.`, `If the slot is taken, try the next cell. If that is taken too, try the one after it.`],
          explain: `23 → remainder 3, cell 3. 33 → remainder 3 but it is taken, so cell 4. 14 → remainder 4, but 33 took it, so cell 5. 43 → remainder 3, and cell 3 (23), cell 4 (33) and cell 5 (14) are all taken, so cell 6. 14 was pushed away because another key took its home slot (4), where it had never collided. This is how a clump grows in linear probing.`,
        },
        'r05-p2': {
          prompt: `In extendible hashing, the global depth is 3 and the local depth of one bucket is 1. **How many directory entries** point to this bucket?`,
          unit: `entries`,
          hints: [`The directory has 2 to the power of (global depth) entries.`, `The smaller the local depth is than the global depth, the more entries point to the same bucket.`],
          explain: `With global depth 3, the directory has 2 × 2 × 2 = 8 entries. A bucket with local depth 1 is decided by only 1 bit. So whatever the other 3 − 1 = 2 bits are, the entry points to the same bucket. 2 bits have 2 × 2 = 4 cases, so there are 4 entries. The general formula is 2 to the power of (global depth − local depth).`,
        },
        'r05-p3': {
          prompt: `Which of the following conditions **cannot use** a hash index?`,
          choices: [`WHERE email = 'a@example.com'`, `WHERE price BETWEEN 100 AND 200`, `WHERE customer_id = 42`, `WHERE name = 'Kayak'`],
          explain: `BETWEEN is a range scan. A hash function sends 100 and 101 to completely different buckets, so there is no way to know where "100 to 200" sits. The other three are all equality searches. You hash the key and look at only one bucket. The type of the column (text or number) does not matter.`,
        },
        'r05-p4': {
          prompt: `What is the advantage of extendible hashing over a static hash table?`,
          choices: [`When the table gets full, you split only the overflowed bucket, and you do not need to insert the other keys again`, `Collisions never happen`, `Keys are stored in sorted order, so you can do range scans`, `You do not need to compute a hash function`],
          explain: `With static hashing, when the table gets full, you must build a bigger table and insert all keys again. Extendible hashing splits only the overflowed bucket, and doubles the directory (an array of pointers) only when needed. Collisions still happen, and you handle them inside the bucket. It is still a hash, so it still has no order.`,
        },
        'r05-p5': {
          prompt: `Split the 600 customers into 4 buckets by the hash value of customer_id. The bucket number is [[hashint4(customer_id) & 3]] (the lowest 2 bits of the hash value). Return the bucket number (bucket) and the number of customers in each bucket (n), ordered by bucket number.`,
          hints: [`SELECT hashint4(customer_id) & 3 AS bucket, count(*) AS n`, `GROUP BY 1 ORDER BY 1`],
          explain: `The customers spread evenly, near 600 ÷ 4 = 150 per bucket. This is exactly what hash join and hash aggregate do when they split a big input into several pieces. If the hash function is not even, rows pile up in one bucket and performance collapses.`,
        },
      },
      paper: { task: `You have a hash table with 8 cells (0 to 7). The slot is the key modulo 8.

1. Insert keys 5, 13, 21, 6 and 14 in this order with **linear probing**. For each key, write the cells you looked at, and draw the final table. After cell 7 comes cell 0.
2. To find key 29, which cells do you look at, and where do you stop?
3. If you insert the same keys with **chaining**, what is the list of each bucket?
4. In one sentence: why do you have to look at every cell to find "keys from 10 to 20" in this table?`, answer: `**1. Linear probing**
- 5 → remainder 5. Put it in cell 5
- 13 → remainder 5. Cell 5 is taken, so cell 6
- 21 → remainder 5. Cells 5 and 6 are taken, so cell 7
- 6 → remainder 6. Cells 6 and 7 are taken, so wrap around to cell 0
- 14 → remainder 6. Cells 6, 7 and 0 are taken, so cell 1

~~~fig
{"type":"boxes","caption":"The final state. 6 and 14 went past the end and wrapped around to the start","rows":[{"label":"Cell number","cells":[{"t":"0","c":"muted"},{"t":"1","c":"muted"},{"t":"2","c":"muted"},{"t":"3","c":"muted"},{"t":"4","c":"muted"},{"t":"5","c":"muted"},{"t":"6","c":"muted"},{"t":"7","c":"muted"}]},{"label":"Stored key","cells":[{"t":"6","sub":"home 6","c":"warn"},{"t":"14","sub":"home 6","c":"warn"},{"t":"","c":"empty"},{"t":"","c":"empty"},{"t":"","c":"empty"},{"t":"5","sub":"home slot","c":"ok"},{"t":"13","sub":"home 5","c":"warn"},{"t":"21","sub":"home 5","c":"warn"}]}]}
~~~

**2.** The remainder of 29 is 5. You look at cell 5 (5), cell 6 (13), cell 7 (21), cell 0 (6) and cell 1 (14) in turn. **Cell 2 is empty**, so you stop there and answer "not found". You looked at six cells to confirm that one key is missing. The longer the clump, the longer the search.

**3. Chaining**: bucket 5 has 5 → 13 → 21, and bucket 6 has 6 → 14. The other buckets are empty.

**4.** The hash function scatters the order of keys, so you cannot know in advance in which cell the keys between 10 and 20 sit.` },
      cards: [
        { q: `What is a collision in a hash table, and what are two typical ways to handle it?`, a: `It is when different keys go to the same bucket. Typical ways are chaining, which attaches a list to each bucket, and linear probing, which goes to the next empty cell.` },
        { q: `What is the weak point of static hashing, and how does extendible hashing solve it?`, a: `With static hashing, when the table gets full you must insert everything again into a bigger table (rehash). Extendible hashing splits only the overflowed bucket, and doubles the directory only when needed.` },
        { q: `What are the global depth and the local depth in extendible hashing?`, a: `The global depth is the number of hash bits the directory looks at. The local depth is the number of bits that all keys in one bucket share. If a bucket whose local depth equals the global depth overflows, the directory doubles.` },
        { q: `Where does a database use hash tables?`, a: `In hash join, hash aggregate and hash index. The page table of the buffer pool is also a hash table.` },
        { q: `What can a hash index not do that a B+Tree can? Why?`, a: `It cannot do range scans and sorting. The hash function scatters the order of keys, so keys that are close go to completely different buckets.` },
      ],
    },
  },
};
