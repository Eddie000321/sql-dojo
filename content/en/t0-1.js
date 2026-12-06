export default {
  track: { id: 't0', title: `Foundations`, blurb: `Tables and keys, the execution order of SELECT, NULL, aggregation and joins. Every later track builds on this.`, goal: `Graduation test: write a query with two joins, GROUP BY and HAVING in five minutes without looking at the docs. Explain in English, 30 seconds each, the difference between WHERE and HAVING and between INNER and LEFT joins.` },
  lessons: {
    'f00-tables-keys': {
      read: `
### A table holds one kind of thing
One table holds one kind of thing (customers, orders, products). One **row** is one such thing. A **column** is one attribute of it.

When you meet a new table, ask this first: **"What is one row?"** The answer is called the grain.

| Table | What one row means |
|---|---|
| customers | one customer |
| orders | one order |
| order_items | one product line inside an order |
| products | one product |

### Primary key (PK): the ID number of a row
A **primary key** is a column that picks out exactly one row. It has two rules: **it cannot repeat, and it cannot be NULL.**

- [[customers.customer_id]] and [[orders.order_id]] are primary keys.
- In [[order_items]], you need both columns [[(order_id, line_no)]] to identify one row. This is called a composite key.

### Foreign key (FK): an arrow to another table
A **foreign key** is a column that holds the PK value of another table. The value 42 in [[orders.customer_id]] means "this order belongs to customer 42 in customers".

A FK can point only to a **row that really exists**. The database rejects an order for a customer who does not exist. This is called referential integrity.

### Three shapes of relationships
| Relationship | Example | What you see in the schema |
|---|---|---|
| 1:N (one-to-many) | one customer, many orders | the "N" side table (orders) has the FK |
| N:M (many-to-many) | orders and products | a link table (order_items) sits in the middle and has two FKs |
| Self-reference | employee and manager | the FK points to the PK of the same table |

> Remember: **the FK is always on the "N" side.** Also, joining the "1" side to the "N" side makes the row count grow. Most join mistakes come from this.

### Four steps to read a schema
1. For each table, say what one row is.
2. Find the PK.
3. Follow and draw the FK arrows.
4. Write 1 and N on each arrow.

The full picture of this practice database (Hanbit Mart) is on the [schema map](#/schema). If you get lost while solving problems, come back there at any time.
`,
      steps: [
        { say: `First, look at the ingredients. One row in customers is one customer, and customer_id is the PK of this table.` },
        { say: `One row in orders is one order. Look at the customer_id column. This number is a FK that points to a row in customers.` },
        { say: `You can also read the schema itself with SQL. information_schema is a "table about tables".` },
        { say: `Follow the FK arrow. To find who made order 3, find the rows with the same customer_id in both tables and join them. You will learn JOIN in detail in a later lesson. For now, just get the feeling of "following the arrow".` },
        { say: `How many product lines does order 3 have? Make a guess before you run it. One order with many lines hanging off it is a 1:N relationship.` },
        { say: `Now build something yourself. It is a small library. First the members table: member_id is the PK, and the name cannot be empty.` },
        { say: `The books table has the same shape.` },
        { say: `This is the loan record. One row means "one member borrowed one book". It has two FKs. Members and books are in a many-to-many (N:M) relationship, and loans is the link table between them.` },
        { say: `Insert the parent rows first. A FK can be inserted only when the row it points to already exists.` },
        { say: `Insert three loans. Haneul borrowed two books, and Doyoon borrowed one.` },
        { say: `Now break a rule on purpose. What happens if you insert member_id 1 again, when it already exists?`, note: `duplicate key value violates unique constraint: two rows cannot have the same PK. Read the error message aloud in English.` },
        { say: `This time, record that member 99, who does not exist, borrowed a book.`, note: `violates foreign key constraint: a FK can point only to a parent that really exists. The database blocked the bad data for you.` },
        { say: `Start from the link table and follow the arrows on both sides. That gives you "who borrowed what".`, note: `The three tables you made here are dropped automatically when the next step grades the problems.` },
      ],
      problems: {
        'f00-p1': {
          prompt: `Read the schema with SQL. Get the column name, type and nullability of the **products** table, **in the order they were defined**.`,
          hints: [`information_schema.columns has one row for every column of every table.`, `WHERE table_name = 'products'`, `ORDER BY ordinal_position gives the order in which the columns were defined.`],
          explain: `This is the first thing you do in a database you have never seen. The "Schema" button on the screen shows the result of this same query.`,
        },
        'f00-p2': {
          prompt: `A PK must have no duplicates. In **customers**, get the total number of rows (total_rows) and the number of distinct customer_id values (distinct_ids) in **one row**. Check that the two numbers are equal.`,
          hints: [`count(*) counts rows.`, `count(DISTINCT customer_id) counts distinct values.`],
          explain: `If the two numbers are equal, customer_id is different in every row. This is also the query to ask "is this column really a key?" when you get a table with no declared PK.`,
        },
        'f00-p3': {
          prompt: `See the 1:N relationship for yourself. Get line_no, product_id and quantity of the product lines in **order 3** (order_id = 3), sorted by line_no ascending.`,
          hints: [`The product lines of an order are in the order_items table.`, `WHERE order_id = 3`],
          explain: `One order (one row in orders) has several order_items rows hanging off it. This is why the PK of order_items is the two columns (order_id, line_no): order_id alone cannot pick out one row.`,
        },
        'f00-p4': {
          prompt: `Create a product review table named **reviews**.

| Column | Type | Rule |
|---|---|---|
| review_id | int | primary key |
| product_id | int | cannot be empty, and points to product_id in products |
| rating | int | only 1 to 5 allowed |
| body | text | no rule |`,
          hints: [`Add the rules after the column definition: PRIMARY KEY, NOT NULL, REFERENCES parent(column), CHECK (condition)`, `product_id int NOT NULL REFERENCES products(product_id)`, `rating int CHECK (rating BETWEEN 1 AND 5)`],
          explain: `PK, FK, NOT NULL and CHECK are ways to write "what data may enter this table" into the schema. Even if the application makes a mistake, the database stops it. Grading inserts one valid row and four rows that break the rules.`,
        },
      },
      paper: { task: `1. Draw four boxes on paper: customers, orders, order_items, products.
2. In each box, write the PK columns and underline them.
3. Draw the FK arrows. Each arrow goes from the table with the FK to the table it points to.
4. Write 1 and N at both ends of each arrow.
5. Under each box, write "One row = one ..." in both Korean and English. Example: One row is one order.

When you finish, compare your drawing with the result of the check query below and with the schema map.` },
    },
    'f01-select-order': {
      read: `
### A table is a set of rows
In the relational model, a table (relation) is a **set of rows (tuples) with no order**. So if you do not use [[ORDER BY]], the order of the result is not guaranteed. It may look sorted today by chance, and look different tomorrow.

SQL is a **declarative** language. You write "what" you want, not "how" to get it. The optimizer decides how to run it.

### Written order is not execution order
We write [[SELECT]] first, but logically the database processes the query like this.

| Order | Clause | What it does |
|---|---|---|
| 1 | FROM / JOIN | builds the source rows |
| 2 | WHERE | filters rows |
| 3 | GROUP BY | groups rows |
| 4 | HAVING | filters groups |
| 5 | SELECT | computes expressions and assigns aliases |
| 6 | ORDER BY | sorts |
| 7 | LIMIT | keeps only the first few |

This one order explains many errors.
- [[WHERE]] runs before [[SELECT]], so **you cannot use an alias made in SELECT inside WHERE.**
- [[ORDER BY]] runs after SELECT, so it can use aliases.
- You cannot use aggregate functions in [[WHERE]], because no groups exist yet. That is the job of [[HAVING]].

> Common interview question: "Explain the execution order of a SQL query." You pass if you can say the table above as it is.
`,
      steps: [
        { say: `First, look at the ingredients. When you meet a new table, make it a habit to check a few rows first.` },
        { say: `Pick only the columns you need, filter by a condition, and sort. Predict before you run: in what order is it processed? (FROM → WHERE → SELECT → ORDER BY → LIMIT)` },
        { say: `Break it on purpose. Predict before you run: why does this query fail?`, note: `When WHERE runs, the alias margin does not exist yet. Read the error message aloud in English.` },
        { say: `Fix it. Use the original expression in WHERE, and use the alias in ORDER BY.` },
      ],
      problems: {
        'f01-p1': {
          prompt: `Get the name and price of **active products** (is_active) with a price from 100 to 300. Sort by price descending, and by name ascending when prices are equal.`,
          hints: [`Use BETWEEN a AND b for a range (both ends included).`, `A boolean column can be used as a condition as it is, like WHERE is_active.`, `ORDER BY price DESC, name`],
          explain: `BETWEEN includes both ends. With two sort keys, list them with a comma. The direction (DESC) belongs to each column separately.`,
        },
        'f01-p2': {
          prompt: `Get the 5 products with the highest margin rate. margin_pct = (price − cost) ÷ price × 100, rounded to one decimal place. Sort by margin rate descending, then by name ascending.`,
          hints: [`ROUND(value, 1)`, `You can use the alias margin_pct made in SELECT inside ORDER BY.`, `LIMIT 5 is applied after the sorting is done.`],
          explain: `ORDER BY and LIMIT run after SELECT, so they can use aliases. A "top N" query is always the combination of ORDER BY and LIMIT.`,
        },
      },
      paper: { task: `1. Cover the paper and write the 7 steps of the logical execution order from memory (from FROM to LIMIT).
2. Next to each step, mark O or X for "Can I use a SELECT alias here?"
3. In the query below, write the execution order number in front of each line.

~~~sql
SELECT city, count(*) AS n
FROM customers
WHERE country = 'KR'
GROUP BY city
HAVING count(*) > 10
ORDER BY n DESC
LIMIT 3;
~~~` },
    },
    'f02-null': {
      read: `
### NULL is not a value. It means "unknown"
[[NULL]] is not zero and not an empty string. It means **unknown**. So a comparison with NULL is neither TRUE nor FALSE. It is **NULL (unknown)**. SQL logic has three values: TRUE, FALSE and UNKNOWN (three-valued logic).

[[WHERE]] lets through **only the rows where the condition is TRUE**. UNKNOWN is dropped.

~~~sql
WHERE email = NULL      -- always UNKNOWN → 0 rows
WHERE email IS NULL     -- the correct way
~~~

### Tools you must know
- [[IS NULL]] / [[IS NOT NULL]]: check for NULL
- [[COALESCE(a, b)]]: b if a is NULL
- [[NULLIF(a, b)]]: NULL if a = b (prevents division by zero: [[x / NULLIF(y, 0)]])
- [[IS DISTINCT FROM]]: compares NULL like a normal value
- [[count(*)]] counts rows. [[count(col)]] counts the values that are **not NULL**. Aggregate functions skip NULL.

### The NOT IN trap
[[x NOT IN (1, 2, NULL)]] is the same as [[x <> 1 AND x <> 2 AND x <> NULL]]. The last term is always UNKNOWN, so the whole expression can never be TRUE. If the subquery returns **even one** NULL, the result is 0 rows.

> Rule for real work: to find "things that do not exist", use **NOT EXISTS** instead of NOT IN.
`,
      steps: [
        { say: `Check the difference between count(*) and count(column). The difference between the two numbers is the number of NULLs.` },
        { say: `Predict before you run: some customers clearly have a NULL email. How many will this query count?`, note: `Zero. email = NULL is UNKNOWN, not TRUE.` },
        { say: `The correct check.` },
        { say: `The NOT IN trap. This query tries to count "customers who have never referred anyone". referred_by has many NULLs. Predict the result.`, note: `0 rows. If the subquery has even one NULL, NOT IN lets nothing through.` },
        { say: `Fix it with NOT EXISTS, and it works correctly.` },
      ],
      problems: {
        'f02-p1': {
          prompt: `Get these in one row: the number of customers **without** an email (no_email) and the number of customers **with** a referrer (referred).`,
          hints: [`count(*) counts all rows. count(email) counts only the rows that are not NULL.`, `The difference between them is the number of NULLs.`, `count(referred_by) counts only the rows that have a referrer.`],
          explain: `You do not need to run two queries with WHERE. Use the fact that count(col) skips NULL.`,
        },
        'f02-p2': {
          prompt: `Get the number of customers (cnt) who have **never referred** another customer. (referred_by is the id of the customer who referred me.)`,
          hints: [`Watch out for the NOT IN + NULL trap.`, `NOT EXISTS (SELECT 1 FROM customers r WHERE r.referred_by = c.customer_id)`, `Or you can remove the NULLs first in the subquery with WHERE referred_by IS NOT NULL.`],
          explain: `NOT EXISTS only checks whether a row exists, so it is safe with NULL. If you use NOT IN, you must remove the NULLs from the subquery.`,
        },
      },
      paper: { task: `Write TRUE, FALSE or NULL as the result of each expression. When you finish, run "Check my hand-written answers" and compare.

| Expression | My answer |
|---|---|
| NULL = NULL | |
| NULL <> 1 | |
| NULL AND FALSE | |
| NULL OR TRUE | |
| 1 IN (1, NULL) | |
| 2 IN (1, NULL) | |
| 2 NOT IN (1, NULL) | |
| COALESCE(NULL, 0) = 0 | |

Finally, write one sentence: "Why does NOT IN return 0 rows when the subquery contains NULL?"` },
    },
    'f03-group-having': {
      read: `
### Aggregation folds many rows into one row
[[GROUP BY]] puts rows with the same key into one group. Aggregate functions ([[count]], [[sum]], [[avg]], [[min]], [[max]]) compute one value for each group. The result has **exactly one row per group**.

### The golden rule
A column in SELECT must be **in GROUP BY or inside an aggregate function**. If a group has many values in a column and you use it as it is, the database cannot decide "the value from which row?".

### WHERE vs HAVING
| | WHERE | HAVING |
|---|---|---|
| When | **before** grouping | **after** grouping |
| What it filters | individual rows | groups |
| Aggregate functions | not allowed | allowed |

As a rule, put row conditions in WHERE. The earlier you filter, the fewer rows you aggregate, so the query is faster.

### Two patterns for real work
- [[count(DISTINCT customer_id)]]: the number of "people" who ordered, not the number of orders.
- Write date ranges as a **half-open interval**: [[order_ts >= '2025-01-01' AND order_ts < '2026-01-01']]. BETWEEN easily misses the end time (23:59:59.999...).
`,
      steps: [
        { say: `Orders per status. You get one row per group.` },
        { say: `Break the golden rule. channel is not in GROUP BY and not inside an aggregate function.`, note: `The key phrase of the error message, "must appear in the GROUP BY clause or be used in an aggregate function", is worth memorizing as a whole.` },
        { say: `Check the order WHERE (row filter), GROUP BY, HAVING (group filter) in one query.` },
      ],
      problems: {
        'f03-p1': {
          prompt: `Get the number of customers per country (customers) and the number of customers with an email (with_email). Sort by number of customers, largest first.`,
          hints: [`GROUP BY country`, `count(email) does not count NULLs.`],
          explain: `You can use several aggregate functions in one GROUP BY.`,
        },
        'f03-p2': {
          prompt: `Look only at orders that were **completed** in **2025**. For each channel, get the number of orders (orders) and the number of distinct customers who ordered (buyers). Keep only the channels with 1000 or more orders.`,
          hints: [`Put row conditions (status, date) in WHERE and the group condition (1000 or more) in HAVING.`, `Use a half-open date interval: order_ts >= '2025-01-01' AND order_ts < '2026-01-01'`, `count(DISTINCT customer_id)`],
          explain: `WHERE reduces the rows before grouping. HAVING filters the groups by the aggregate result. If you swap their places, you get an error or a slower query.`,
        },
      },
      paper: { task: `Aggregate the 6 rows below by hand.

| dept | salary |
|---|---|
| Data | 100 |
| Data | 140 |
| Sales | 90 |
| Eng | 120 |
| Eng | 160 |
| Eng | 110 |

1. Write a table of count(*), sum(salary) and avg(salary) with GROUP BY dept.
2. Which rows are left if you apply HAVING count(*) >= 2?
3. What changes in the result if you apply WHERE salary >= 110 first instead? (See the difference between HAVING and WHERE yourself.)` },
    },
    'f04-join-basic': {
      read: `
### A join makes pairs of rows where the condition is true
[[A JOIN B ON condition]] tries each row of A with each row of B. It keeps only the pairs where the condition is TRUE.

- **INNER JOIN**: keeps only the rows that have a match on both sides.
- **LEFT JOIN**: keeps all rows of the left side. If there is no match, the right columns are filled with NULL.

### The row count changes (cardinality)
Before you join, always ask: **"Is this join 1:1 or 1:N?"**
- One order : N order lines. After the join, the order information is **repeated** N times (fan-out).
- If you sum a repeated value as it is, you get **double counting**. This is the bug analysts make most often.

### Two traps of LEFT JOIN
1. **count(*)** counts a row with no match as 1. To count the matches, use [[count(right_column)]].
2. If you put a condition on the right table in **WHERE**, the rows filled with NULL are dropped, and the query becomes an INNER JOIN. Put the right-side condition in **ON**.

~~~sql
-- customers with no orders are kept
FROM customers c LEFT JOIN orders o
  ON o.customer_id = c.customer_id AND o.status = 'refunded'

-- customers with no orders disappear (effectively an INNER JOIN)
FROM customers c LEFT JOIN orders o
  ON o.customer_id = c.customer_id
WHERE o.status = 'refunded'
~~~
`,
      steps: [
        { say: `INNER JOIN: attach the customer name to each order. Make it a habit to use table aliases (o, c).` },
        { say: `LEFT JOIN: customers with no orders stay in the result with 0. Think about why we use count(o.order_id).` },
        { say: `Check the difference between ON and WHERE by the row count. Predict why the two queries give different results, then run them.`, note: `The ON version is larger, because it keeps one row for each customer without a refunded order. The WHERE version equals the number of refunded orders.` },
      ],
      problems: {
        'f04-p1': {
          prompt: `Look only at **completed orders**. For each product, get the units sold (units) and the revenue (revenue), and show the top 5 by revenue. Revenue = quantity × unit_price × (1 − discount_pct), rounded to two decimal places.`,
          hints: [`Join three tables: order_items → orders (to check the status) → products (for the name).`, `GROUP BY p.product_id, p.name`, `ORDER BY revenue DESC LIMIT 5`],
          explain: `The grain of the aggregation is one line of order_items. The joins to orders and products are N:1 joins that only "attach" information to each line, so the row count does not grow.`,
        },
        'f04-p2': {
          prompt: `Get the number of products per category. **Categories with no products must also appear, with 0.** Sort by category name.`,
          hints: [`Put categories on the left and LEFT JOIN products.`, `Use count(p.product_id), not count(*).`],
          explain: `In a LEFT JOIN, the right columns are NULL for a row with no match. count(p.product_id) does not count NULL, so it gives 0. count(*) gives 1.`,
        },
      },
      paper: { task: `Join the two tables by hand.

| A.id |
|---|
| 1 |
| 2 |
| 3 |

| B.a_id | B.v |
|---|---|
| 1 | x |
| 1 | y |
| 4 | z |

1. Write all result rows of A INNER JOIN B ON A.id = B.a_id, and write the row count.
2. The result and row count of A LEFT JOIN B.
3. The result and row count of A FULL JOIN B.
4. Write in one sentence why id = 1 appears twice in the result (this is fan-out).` },
    },
  },
};
