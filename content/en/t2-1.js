export default {
  track: { id: 't2', title: `Data Engineer`, blurb: `Table design, cleaning, idempotent loads, history tracking and data tests. Go from someone who writes queries to someone who builds tables people can trust.`, goal: `Graduation goal: given a dirty source table, you can write, in 30 minutes and without notes, (1) a cleaning query, (2) a target table with constraints, (3) an upsert load that is safe to run twice, and (4) three data tests. You can also explain idempotency, incremental loads, SCD Type 2 and the star schema in English, one minute each.` },
  lessons: {
    'e01-ddl-constraints': {
      read: `
### Choosing the type is the first quality decision
| What to store | Recommended type | Common mistake |
|---|---|---|
| Money, exact decimals | [[numeric(12,2)]] | [[float]] cannot represent 0.1 exactly |
| A point in time | [[timestamp]] / [[timestamptz]] | Storing it as text breaks sorting and range filters |
| A calendar date | [[date]] | An integer like 'YYYYMMDD' |
| True/false | [[boolean]] | 'Y' / 'N' strings |
| Identifier | [[int]] / [[bigint]] | Using a value that can change, such as an email, as the key |

### The five constraints
| Constraint | What it guarantees | Key point to remember |
|---|---|---|
| [[NOT NULL]] | A value must be present | |
| [[PRIMARY KEY]] | Uniquely identifies a row | UNIQUE + NOT NULL, one per table |
| [[UNIQUE]] | No duplicates | **Multiple NULLs are allowed** |
| [[FOREIGN KEY]] | The referenced row really exists (referential integrity) | It does not automatically create an index on the referencing column |
| [[CHECK]] | A rule on a single row | **If the condition is NULL, the row passes** |

### Why enforce rules in the database and not in application code?
Validation in code only stops writes that go through that code. A constraint stops **every path**: batch jobs, manual UPDATEs and other services. It is much cheaper to keep bad data out than to find and fix it after it gets in.

> A common interview question: "What is the difference between PRIMARY KEY and UNIQUE?" The answer: whether NULL is allowed, how many you can have per table, and the fact that a foreign key references the primary key by default.

> Analytical warehouses (BigQuery, Snowflake, Redshift) often accept PK/FK declarations but **do not enforce** them. That is why you need the data tests in lesson e10.
`,
      steps: [
        { say: `Create a coupons table with constraints. Notice where each kind goes. Column constraints apply to one column. A table constraint can cover several columns, like the last CHECK.` },
        { say: `Insert valid data. The max_uses value in the first row is NULL. Predict before you run it: does it pass CHECK (max_uses > 0)?`, note: `It passes. NULL > 0 is UNKNOWN, and CHECK rejects a row only when the condition is FALSE. NOT NULL is the constraint that requires a value.` },
        { say: `Now break a rule. Use a 150% discount.`, note: `The error message shows the name of the violated constraint (coupons_discount_pct_check). A named constraint lets you find the cause quickly during an incident.` },
        { say: `FOREIGN KEY: an order for a customer who does not exist cannot be inserted.` },
        { say: `Why you should not store money in a float. Predict before you run it: is 0.1 + 0.2 equal to 0.3?` },
      ],
      problems: {
        'e01-p1': {
          prompt: `Create a product review table named **reviews**.

- review_id: integer, primary key (you supply the value)
- product_id: references products, required
- customer_id: references customers, required
- rating: integer from 1 to 5, required
- body: text, optional
- created_at: timestamp, required
- One customer can write **only one** review per product.

The grader tries several INSERTs to check that each constraint really blocks bad data.`,
          hints: [`Column constraints: review_id int PRIMARY KEY, product_id int NOT NULL REFERENCES products(product_id)`, `rating int NOT NULL CHECK (rating BETWEEN 1 AND 5)`, `"One review per customer per product" spans two columns, so use a table constraint: UNIQUE (product_id, customer_id)`],
          explain: `Each business rule becomes one constraint. Without NOT NULL on rating, CHECK lets NULL through (see attempt 8).`,
        },
        'e01-p2': {
          prompt: `Add a constraint to the existing **products** table for this rule: "cost cannot be greater than price". A cost **equal to** the price is allowed.`,
          hints: [`ALTER TABLE products ADD CONSTRAINT name CHECK (condition);`, `When you add a constraint, every existing row is checked. If any row violates it, the ALTER fails.`, `Equal is allowed, so use <=.`],
          explain: `Naming the constraint yourself makes it easier to handle in error messages and migrations. On a large production table, add it as NOT VALID first and VALIDATE it later. This shortens the lock time.`,
        },
      },
      paper: { task: `1. Cover the page and write the CREATE TABLE statements for these two tables. All five constraints must appear at least once.
   - authors(author_id, name, email): email must be unique
   - books(book_id, author_id, title, price, published_on): price must be greater than 0

2. Answer each question in one sentence.
   - What happens if you insert NULL twice into a UNIQUE column?
   - What happens if you insert NULL into a column with CHECK (price > 0)?
   - How is PRIMARY KEY different from UNIQUE NOT NULL?

3. Run "Check my handwritten answer" to verify your first two answers to question 2.` },
    },
    'e02-normalization': {
      read: `
### Three anomalies caused by duplicate storage
Picture a wide table where each order line carries a copy of the customer's city.
- **Update anomaly**: when a customer moves, you must fix every line. If you miss one, the same customer has two cities.
- **Insert anomaly**: a customer with no orders yet has nowhere to be stored.
- **Delete anomaly**: deleting the last order also deletes the customer's information.

### Functional dependency (FD)
[[X → Y]] means: if two rows have the same X, they must have the same Y. Example: [[customer_id → city]]. Normalization finds columns that depend on something other than the key. Then it **moves them into a table keyed by that determinant**.

| Normal form | Rule | Example of a violation |
|---|---|---|
| 1NF | One value per cell, no repeating groups | tags = 'a,b,c' / columns phone1, phone2 |
| 2NF | No column depends on only **part** of a composite key | The key is (order_id, line_no), but order_ts is determined by order_id alone |
| 3NF | No dependency between non-key columns (transitive dependency) | customer_id → city → country |
| BCNF | Every determinant is a candidate key | A stricter version of 3NF |

A sentence to memorize: **"The key, the whole key, and nothing but the key."**

### Checking an FD with data
~~~sql
SELECT x FROM t GROUP BY x HAVING count(DISTINCT y) > 1;
-- 0 rows means X → Y holds in the current data
~~~
> Data can only **disprove** an FD. The FD itself comes from a business rule ("a customer has exactly one city").

### A decomposition must be lossless
When you join the split tables back together, you must get the original table back **exactly** (lossless join). If rows appear or disappear, the decomposition is wrong.

> Normalization is not always the right answer. Write-heavy OLTP systems are normalized. Read-heavy analytical models are denormalized on purpose (next lesson).
`,
      steps: [
        { say: `Join four normalized tables to build a wide, spreadsheet-like table. Look at which values repeat.` },
        { say: `Measure the duplication. How many times is one customer's city stored?` },
        { say: `Trigger an update anomaly. Change the city on just one row of customer 1, then run the FD check query. Predict before you run it: how many rows will the check query return?`, note: `It returns one row. Now the table gives two answers to "Where does customer 1 live?" In a normalized customers table, you would fix one row and be done.` },
        { say: `Check that the decomposition is lossless: the wide table and the join of the four normalized tables have the same number of rows.` },
      ],
      problems: {
        'e02-p1': {
          prompt: `In the prepared **enrollments_wide** table (enrollment records), check the functional dependency **course_id → course_title**. Find each course_id that violates it, together with the number of different titles attached to that course (titles). Order by course_id.`,
          hints: [`GROUP BY the determinant (course_id).`, `HAVING count(DISTINCT course_title) > 1`, `Titles that differ only in letter case count as different values.`],
          explain: `This table already has an update anomaly. The course title is copied into every enrollment record, so someone changed only some of the copies. If you split out a courses table, this becomes structurally impossible.`,
        },
        'e02-p2': {
          prompt: `Decompose the prepared **enrollments_wide** table (this time the data has no contradictions) into 3NF. Create these four tables with CREATE TABLE … AS SELECT.

- **students**(student_id, student_name)
- **instructors**(instructor, instructor_office)
- **courses**(course_id, course_title, instructor)
- **enrollments**(student_id, course_id, grade)

The grader checks the row count of each table. It also checks that joining the four tables restores the original with nothing missing (rows_lost = 0).`,
          hints: [`Each table is "a determinant plus the columns it determines": student_id → student_name, course_id → course_title and instructor, instructor → instructor_office`, `The same student appears many times, so you need SELECT DISTINCT.`, `The key of enrollments is (student_id, course_id), and grade depends on the whole key.`],
          explain: `student_name depends on only part of the key (student_id), which violates 2NF. instructor_office depends on instructor, which is not a key, so it violates 3NF (transitive dependency). Split out one table per determinant. In real projects you would also add PKs and FKs.`,
        },
        'e02-p3': {
          prompt: `The **customers** table in the practice database hides a transitive dependency: customer_id → city → country (a city determines its country). If you decompose to 3NF, find the **contents of the new cities table**. Order by city.`,
          hints: [`Select only the determinant (city) and the column it determines (country).`, `SELECT DISTINCT city, country`, `First run the FD check query to confirm that city → country really holds.`],
          explain: `The fact "which country a city is in" was repeated on every customer row. Now it takes one row per city. In practice, though, people sometimes keep this much duplication for convenience. Normalization is not a rule. It is a judgment about cost and benefit.`,
        },
      },
      paper: { task: `A table R(order_id, line_no, product_id, product_name, customer_id, customer_city, quantity) has the key (order_id, line_no). These functional dependencies hold.

~~~
(order_id, line_no) → product_id, quantity
order_id            → customer_id
customer_id         → customer_city
product_id          → product_name
~~~

1. Circle the dependencies that violate 2NF. Mark the ones that violate 3NF with a triangle.
2. Decompose R into 3NF tables. Write the columns and the key of each table.
3. Write one sentence each giving an update, insert and delete anomaly example for this table.
4. Write "The key, the whole key, and nothing but the key" and mark which normal form each phrase stands for.

The answer structure already exists in the practice database: order_items, orders, customers, products. Use "Check my handwritten answer" to see the columns of the four tables and compare.` },
    },
    'e03-star-schema': {
      read: `
### OLTP and OLAP have different goals
| | OLTP (operational) | OLAP (analytical) |
|---|---|---|
| Job | Write or read one order | Aggregate two years of orders |
| Design | Normalized (write consistency) | Denormalized (simple, fast reads) |
| Queries | Short and many | Long and few |
| Storage | Row-oriented | Column-oriented is better |

### The star schema
A **fact table** sits in the middle, and **dimension tables** surround it.
- A **fact** is a measurement of an event that happened. It holds numbers (quantity, amount) and keys to the dimensions. It is long and narrow.
- A **dimension** is the context of the event: who, what, when, where. It is short and wide. Hierarchies (category → department) are **flattened in advance** into columns.

~~~
            dim_date
               |
dim_customer — fact_sales — dim_product
               |
           dim_channel
~~~

### The most important sentence: grain
First declare, in one sentence, **"What is one row of this fact table?"** Example: "One product line of a completed order".
- Once the grain is fixed, you can decide which dimensions and measures belong in the table.
- If you mix grains in one table (repeating an order-level shipping fee on every line), the totals are wrong.

Kimball's four steps: (1) choose the business process, (2) **declare the grain**, (3) choose the dimensions, (4) choose the measures.

### Terms to know
- **Surrogate key**: a meaningless integer key assigned by the warehouse instead of the source system's key. You need it for history tracking (e07).
- **Date dimension**: one row per date. Day of week, quarter and holiday flag are precomputed.
- **Additivity**: amounts and quantities can be summed across any dimension (additive). Balances and inventory must not be summed over time (semi-additive). Ratios must not be summed.

> A common interview question: "What is the difference between a fact and a dimension? What is grain?" The three paragraphs above are your answer.
`,
      steps: [
        { say: `Build the date dimension. Use generate_series to create one row per day, and precompute the attributes you need for analysis.` },
        { say: `Product dimension: flatten the category hierarchy (up to 3 levels) into a department column. Analysis queries no longer have to walk the hierarchy every time.` },
        { say: `The fact table. Grain declaration: "one product line of a completed order". It holds only the measures (quantity, revenue) and the dimension keys.` },
        { say: `Validate the grain: the row count and the number of distinct grain keys must be equal. Predict before you run it: if the two numbers differ, what went wrong?`, note: `If they differ, a join inflated the rows (fan-out) or the grain declaration is wrong. This is the first check you run after building a fact table.` },
        { say: `Star join: put the fact table in the center, attach the dimensions and aggregate. Every join is N:1, so the row count does not grow.` },
      ],
      problems: {
        'e03-p1': {
          prompt: `Build the fact table **fact_sales** yourself. The grain is "one product line of a **completed order**".

Columns: order_id, line_no, date_key (**date type**, the order date), customer_id, product_id, quantity, revenue (quantity × unit_price × (1 − discount_pct), 2 decimal places)

The grader checks the row count, the number of grain keys, total quantity, total revenue, and the first and last dates.`,
          hints: [`CREATE TABLE fact_sales AS SELECT … FROM order_items i JOIN orders o …`, `The grain says 'completed order': WHERE o.status = 'completed'`, `order_ts is a timestamp. To join it with the date dimension, convert it with o.order_ts::date.`],
          explain: `order_items decides the grain. orders only adds attributes through an N:1 join, so the row count does not change. If you joined payments here instead, split payments would break the grain.`,
        },
        'e03-p2': {
          prompt: `Using the prepared star schema (**fact_sales**, **dim_date**, **dim_product**), find **revenue by quarter and department for 2025**. Order by quarter, then by revenue from largest to smallest within each quarter.`,
          hints: [`Put the fact table in FROM and join the two dimensions.`, `Use the dim_date columns for the year filter and the quarter: WHERE d.year = 2025`, `GROUP BY d.quarter, p.department`],
          explain: `In a star schema, every analysis query has the same shape: the fact table, plus the dimension joins you need, with filters and grouping on dimension attributes. Notice that date functions and category hierarchy walking have disappeared from the query.`,
        },
        'e03-p3': {
          prompt: `Using the same star schema, compare the number of orders (orders) and revenue (revenue) on **weekends and weekdays**. Order by is_weekend (false first). The order count means the **number of orders** (not the number of lines).`,
          hints: [`GROUP BY dim_date.is_weekend.`, `The grain of the fact table is the line. The number of orders is count(DISTINCT f.order_id).`],
          explain: `If you know the grain, you know right away that count(*) means "number of lines". To count a unit larger than the grain (orders), you need DISTINCT.`,
        },
      },
      paper: { task: `Design, on paper, a star schema for analyzing a **behavior log (events)**.

1. Declare the grain in one sentence. ("One row of fact_events is …")
2. Draw the fact table in the center and 3 to 4 dimensions around it, and connect them with lines. Write 3 attributes for each dimension.
3. Write the measures that go in the fact table. Events have no amount. What do you count? (This kind of fact is called a factless fact.)
4. Write the grain of each table in the practice database (orders, order_items, payments, events), one line each.
5. Explain, using grain, why revenue comes out wrong if you join order_items and payments directly on order_id.` },
    },
    'e04-cleaning': {
      read: `
### Principle: never modify the source
Load external data as it is into a raw table where **every column is text**. A failed type conversion must never stop the load. Do the cleaning in queries on top of it (a view or a next-stage table). If the raw data is kept, you can rerun when a rule turns out to be wrong.

~~~
raw (all text, immutable)  →  staging (cleaned, typed)  →  mart (business model)
~~~

### Kinds of dirt and the tools for them
| Problem | Example | Tool |
|---|---|---|
| Whitespace, letter case | '  Emma@X.com ' | [[trim()]], [[lower()]] |
| Many ways to say "empty" | '', 'N/A', '-' | [[NULLIF(x, '')]], CASE |
| Formatted numbers | '$1,200.00' | [[regexp_replace(x, '[^0-9.-]', '', 'g')]] |
| Inconsistent codes | 'usa', 'U.S.', 'US' | CASE mapping (or a mapping table) |
| Invalid dates | '2025-13-01' | Validate, then convert |
| Duplicates | The same key twice | Keep only the latest row per key (e05) |

### One bad row makes the whole cast fail
[[amount_text::numeric]] fails the **entire query** if even one row cannot be converted. So you **clean or validate first**, then convert.

~~~sql
-- clean, then cast: keep only digits, dot and sign; turn empty strings into NULL
NULLIF(regexp_replace(amount_text, '[^0-9.-]', '', 'g'), '')::numeric

-- validate, then cast (PostgreSQL 16+): cast only when the value can be cast
CASE WHEN pg_input_is_valid(order_date_text, 'date')
     THEN order_date_text::date END
~~~

> Cleaning means **flagging, not throwing away**. Leave a failed conversion as NULL and keep the original text column next to it. Later you can trace "Why is this NULL?"

> A common interview question: "How do you convert a string column that contains bad values to a number?" In PostgreSQL, the equivalent of TRY_CAST in other databases is pg_input_is_valid or a regex check.
`,
      steps: [
        { say: `Look at the whole raw table. It has only 20 rows, so count the kinds of dirt yourself.` },
        { say: `Just try a plain cast first. Predict before you run it: which row fails, and why?`, note: `One row with "$35.00" makes all 20 rows fail. In a production batch, this is the moment the pipeline stops at night.` },
        { say: `Clean, then convert: keep only digits, dots and minus signs, turn empty strings into NULL, then cast to numeric.` },
        { say: `Validate, then convert: convert only the values that can become dates, and use NULL for the rest. Keep the original text column beside it.` },
        { say: `Standardize codes: keep only letters, uppercase them, then map the known variants. Check at a glance which raw value maps to which code.` },
      ],
      problems: {
        'e04-p1': {
          prompt: `Clean the emails in **raw_orders_feed**: trim leading and trailing whitespace and lowercase everything. Return all rows ordered by raw_id. (If the email is NULL, keep NULL.)`,
          hints: [`lower(trim(customer_email))`, `If NULL goes into a function, NULL comes out. You do not need to handle it separately.`],
          explain: `Email addresses are case-insensitive, so you must standardize to lowercase for joins and duplicate checks to work. Before cleaning, rows 2 and 10 look like different customers.`,
        },
        'e04-p2': {
          prompt: `Convert **amount_text** to a numeric amount. Remove currency symbols, commas and spaces, and treat 'N/A' and the empty string as NULL. Then **exclude rows where the amount is NULL or less than or equal to 0**, and return the rest ordered by raw_id.`,
          hints: [`regexp_replace(amount_text, '[^0-9.-]', '', 'g') keeps only digits, dots and signs.`, `An empty string cannot be cast to numeric. Turn it into NULL first with NULLIF(…, '').`, `To use the converted value in a condition, wrap the query in a CTE or subquery. amount > 0 also filters out NULL.`],
          explain: `Split the work into steps: clean, convert, then filter by the business rule. This way you can check each step on its own. In WHERE amount > 0, NULL is UNKNOWN, so those rows drop out automatically.`,
        },
        'e04-p3': {
          prompt: `Build a cleaned order list. **Exclude rows where order_ref is NULL**, and order by raw_id.

- order_ref: trim whitespace, uppercase
- email: trim whitespace, lowercase
- amount: numeric ('N/A' and the empty string become NULL, remove symbols and commas. Keep negative values and 0 as they are)
- order_date: date type. NULL if it cannot be converted to a date
- country: a two-letter uppercase code. 'Korea' and 'South Korea' → KR, 'usa' and 'U.S.' → US, and for everything else keep only the letters and uppercase them`,
          hints: [`Combine the expressions from steps 3, 4 and 5 of the walkthrough into one SELECT.`, `Date: CASE WHEN pg_input_is_valid(order_date_text, 'date') THEN order_date_text::date END`, `Country: first keep only letters with regexp_replace(country_text, '[^A-Za-z]', '', 'g') and apply upper(), then map the result with CASE.`],
          explain: `This SELECT is the staging model. In real projects you save it as a view or a table. If the mapping rules get long, join a mapping table instead of using CASE. Note that duplicate orders (the same order_ref) are still there. The next lesson handles them.`,
        },
      },
      paper: { task: `Apply the expression NULLIF(regexp_replace(x, '[^0-9.-]', '', 'g'), '') to the raw values below, and write the results by hand. Also mark with O / X whether each result can be cast to numeric.

| Raw value x | Cleaned result | numeric cast |
|---|---|---|
| ' 1,200.50 ' | | |
| '$35' | | |
| 'N/A' | | |
| '' | | |
| '-7.5' | | |
| '12-34' | | |

The last row is a trap. In one sentence, write which inputs this expression cannot filter out, and how you would fix that.` },
    },
  },
};
