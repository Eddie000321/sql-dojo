export default {
  lessons: {
    'f05-anti-semi-self': {
      read: `
### Semi-join: only ask "is there a match?"
Say you want customers who have ever had a refund. If you use a JOIN, a customer with 3 refunds appears 3 times. Removing those copies with DISTINCT is the long way around. If you only need to know whether a match **exists**, use [[EXISTS]]. It stops as soon as it finds one match, so rows are not multiplied.

~~~sql
SELECT c.* FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o
              WHERE o.customer_id = c.customer_id AND o.status = 'refunded');
~~~

### Anti-join: "rows with no match"
There are three ways to write it.

| Method | NULL-safe | Note |
|---|---|---|
| [[NOT EXISTS (...)]] | Safe | Recommended |
| [[LEFT JOIN ... WHERE b.key IS NULL]] | Safe | Often gives the same execution plan |
| [[NOT IN (subquery)]] | **Dangerous** | Returns 0 rows if the subquery contains NULL |

### Self-join: one table, two roles
In [[employees]], [[manager_id]] points to [[emp_id]] in the same table. You use the table twice and join it to itself. One copy plays the **employee role (e)**. The other plays the **manager role (m)**. Aliases are required.

> The CEO has a NULL manager_id. An INNER JOIN drops the CEO. A LEFT JOIN keeps the CEO.
`,
      steps: [
        { say: `Anti-join 1: use a LEFT JOIN, then keep only the rows with no match. Find the products that have never been sold.` },
        { say: `Anti-join 2: answer the same question with NOT EXISTS. Check that the result is the same.` },
        { say: `Self-join: attach each employee's manager name. It is a LEFT JOIN, so the CEO stays in the result.` },
      ],
      problems: {
        'f05-p1': {
          prompt: `Count the **customers who have no orders at all**, by country. Sort by count, highest first. Break ties by country code.`,
          hints: [`NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)`, `Then GROUP BY country on that result.`],
          explain: `Use an anti-join to narrow down the rows first. Then aggregate.`,
        },
        'f05-p2': {
          prompt: `Find the **number of customers who have at least one** refunded order (cnt). Count customers, not refunds.`,
          hints: [`A JOIN repeats a customer once for every refund.`, `Use EXISTS, or count(DISTINCT customer_id).`],
          explain: `A semi-join never multiplies the left rows. For questions like "how many people have ever done X", EXISTS states the intent most clearly.`,
        },
        'f05-p3': {
          prompt: `Find the **number of direct reports** (reports) for each manager. Sort by reports, highest first. Break ties by manager name.`,
          hints: [`employees e JOIN employees m ON m.emp_id = e.manager_id`, `GROUP BY the m side.`],
          explain: `Even when it is the same table, different aliases let you treat the copies as different tables. Here e is the report and m is the manager.`,
        },
      },
      paper: { task: `Write a query for "customers with no orders" in **three ways** on paper.

1. NOT EXISTS
2. LEFT JOIN ... IS NULL
3. NOT IN

Next to each method, answer this: what result do you get if orders.customer_id contains NULL?
Finally, draw a picture of the difference between EXISTS and JOIN + DISTINCT. Show how many times each left row appears.` },
    },
    'f06-subquery-cte': {
      read: `
### Three shapes of subquery
| Shape | Where | What it returns |
|---|---|---|
| Scalar | SELECT, WHERE | One value |
| Derived table | FROM | A table |
| Correlated | WHERE, SELECT | A different value for each outer row |

A **correlated subquery** refers to a column of the outer query. Logically, you can think of it as running once for each outer row. In practice, the optimizer sometimes rewrites it as a join.

### CTE: giving a query a name
[[WITH name AS (query)]] gives an intermediate result a name. You can split a complex analysis into **steps that read from top to bottom**.

~~~sql
WITH order_totals AS (      -- step 1: amount per order
  SELECT ...
),
customer_totals AS (        -- step 2: total per customer (reuses step 1)
  SELECT ... FROM order_totals ...
)
SELECT ... FROM customer_totals;   -- step 3: final result
~~~

- You can **reference the same CTE several times**. With a subquery, you have to copy and paste it.
- Since PostgreSQL 12, a CTE is **inlined** into the main query by default, so the optimizer can work on it. To force it to be computed once and reused, use [[AS MATERIALIZED]].

> Good habit: if a query has two or more steps of joins and aggregation, split it into CTEs. Write a comment on each CTE that says **what one row means (the grain)**.
`,
      steps: [
        { say: `Scalar subquery: products that cost more than the average. The inner query returns one value.` },
        { say: `Correlated subquery: the most expensive product in each category. The inner query refers to the outer p.category_id.` },
        { say: `CTE pipeline: amount per order, then the order count and average order amount per customer. Try to explain out loud what one row of each CTE means.` },
      ],
      problems: {
        'f06-p1': {
          prompt: `Use a CTE to compute the **order amount** (the sum of line revenue) of each completed order. Then return one row with the number of orders above the average order amount (big_orders) and the total number of completed orders (all_orders).`,
          hints: [`Reuse the order_totals CTE from step 3 of the walkthrough.`, `You can reference a CTE several times: WHERE total > (SELECT avg(total) FROM order_totals)`, `SELECT (SELECT count(*) ... ) AS big_orders, (SELECT count(*) ...) AS all_orders`],
          explain: `Far fewer than half of the orders are above the average. When the amount distribution has a long right tail, the mean is larger than the median. This is why an analyst should not report only the mean.`,
        },
        'f06-p2': {
          prompt: `Find each customer's **first order time**. Then count the customers whose first order was in 2025, by month. month is a YYYY-MM string. Sort by month.`,
          hints: [`Step 1 CTE: SELECT customer_id, min(order_ts) AS first_ts FROM orders GROUP BY customer_id`, `to_char(first_ts, 'YYYY-MM')`, `WHERE first_ts >= '2025-01-01'`],
          explain: `For a two-step problem where you aggregate something that is already aggregated, a CTE is the easiest to read. GROUP BY 1 means the first expression in the SELECT list.`,
        },
      },
      paper: { task: `1. Rewrite the nested query below on paper, using two CTEs (per_customer and stats).

~~~sql
SELECT count(*)
FROM (SELECT customer_id, count(*) AS n FROM orders GROUP BY customer_id) t
WHERE n > (SELECT avg(n) FROM (SELECT customer_id, count(*) AS n
                               FROM orders GROUP BY customer_id) t2);
~~~

2. What disappeared when you switched to CTEs? (Hint: the same subquery was written twice.)
3. Write a one-line example of each: scalar, derived table and correlated subquery.` },
    },
    'f07-case-conditional': {
      read: `
### CASE is the if of SQL
~~~sql
CASE WHEN price < 100 THEN 'low'
     WHEN price < 500 THEN 'mid'
     ELSE 'high' END
~~~
It checks the branches from the top. It picks only the first branch that is true. If there is no ELSE and no branch is true, the result is NULL. CASE is an **expression that returns a value**. You can use it in SELECT, WHERE, GROUP BY and ORDER BY.

### Conditional aggregation: many metrics in one scan
You do not write three queries to get "completed count, cancelled count and total count".

~~~sql
-- Standard SQL (works in any database)
sum(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END)

-- PostgreSQL FILTER (easier to read)
count(*) FILTER (WHERE status = 'cancelled')
~~~

A **pivot**, which turns rows into columns, uses the same technique.

### A trap when computing ratios: integer division
In PostgreSQL, [[integer / integer]] gives an **integer**. [[7 / 2]] is 3. For a ratio, always make one side a decimal.

~~~sql
round(100.0 * count(*) FILTER (WHERE ...) / count(*), 1)
~~~

> If the denominator can be 0, wrap it in [[NULLIF(denominator, 0)]]. This avoids a divide-by-zero error.
`,
      steps: [
        { say: `Use CASE to group products into price bands. Put a number in front of each label to make sorting easy.` },
        { say: `Pivot with conditional aggregation. Channel is the row. Status is the column.` },
        { say: `The integer division trap. Predict the three values before you run the query.` },
      ],
      problems: {
        'f07-p1': {
          prompt: `Find the **cancel rate** (cancel_rate_pct) for each channel. It is cancelled orders / all orders * 100, rounded to one decimal place. Sort by channel name.`,
          hints: [`count(*) FILTER (WHERE status = 'cancelled')`, `Multiply by 100.0 to avoid integer division.`, `round(…, 1)`],
          explain: `Multiply by 100.0 (numeric) first. Then the whole expression uses decimal arithmetic. If you multiply by 100, the division is an integer division and the decimal part is lost.`,
        },
        'f07-p2': {
          prompt: `Pivot the completed orders of 2025 with **quarter as rows and customer segment as columns**. quarter is an integer from 1 to 4. Sort by quarter.`,
          hints: [`Join orders and customers to get segment.`, `extract(quarter FROM o.order_ts)::int`, `count(*) FILTER (WHERE c.segment = 'consumer')`],
          explain: `Pivot = GROUP BY (for the rows) + one conditional aggregate per column. The limit of a SQL pivot is that you must know the column values in advance.`,
        },
      },
      paper: { task: `1. Write on paper an expression that gives the count for each status in one row, side by side. Write it in two forms: with sum(CASE …) and with FILTER.
2. Compute the cancel rate (%) of the 6 rows below by hand. Then write the results of 100 * 2 / 6 and of 100.0 * 2 / 6.

| order | status |
|---|---|
| 1 | completed |
| 2 | cancelled |
| 3 | completed |
| 4 | completed |
| 5 | cancelled |
| 6 | pending |` },
    },
    'f08-set-ops': {
      read: `
### Stacking results on top of each other
A join attaches tables **side by side**. A set operation stacks results **one on top of the other**. The two queries must have the same number of columns and matching types.

| Operation | Meaning | Duplicates |
|---|---|---|
| [[UNION]] | Union | Removed |
| [[UNION ALL]] | Just append | Kept |
| [[INTERSECT]] | Rows that appear in both | Removed |
| [[EXCEPT]] | Rows in the top result but not in the bottom | Removed |

### UNION vs UNION ALL
To remove duplicates, [[UNION]] does extra **sorting or hashing**. If duplicates cannot happen, or you need to keep them, **UNION ALL** is faster and its intent is clearer. Use UNION ALL by default. Use UNION only when you need to remove duplicates.

### DISTINCT applies to the "whole row"
[[SELECT DISTINCT a, b]] removes duplicate (a, b) pairs. It does not remove duplicates of a alone.

> Warning sign: a join result looks wrong, you add DISTINCT, and now it "looks right". Most of the time, **the join is inflating the rows**. Do not hide it with DISTINCT. Fix the join (use EXISTS or pre-aggregate).
`,
      steps: [
        { say: `UNION removes duplicates. UNION ALL leaves them. Compare the row counts of the two results.` },
        { say: `INTERSECT: customers who ordered through web and also through store.` },
        { say: `EXCEPT: users who visited the site in 2025 (events) but never placed an order.` },
      ],
      problems: {
        'f08-p1': {
          prompt: `Find the number of customers (cnt) who **ordered through the web channel but never through the store channel**.`,
          hints: [`The set of web customers EXCEPT the set of store customers.`, `Wrap the set operation as FROM (…) s and run count(*).`],
          explain: `EXCEPT removes duplicates, so only one row per customer is left. NOT EXISTS can give the same answer.`,
        },
        'f08-p2': {
          prompt: `Build the **activity timeline of customer 1 since November 1, 2025**. Combine orders (order_ts, kind = 'order') and payments (paid_at, kind = 'payment') into one list. Sort by time, then by kind for ties.`,
          hints: [`Join the two SELECTs with UNION ALL. Match the number and types of columns.`, `payments has no customer_id, so join it with orders.`, `Write ORDER BY only once, at the very end of the whole set operation.`],
          explain: `Turning events from different tables into one timeline is a classic use of UNION ALL. The column names come from the first SELECT.`,
        },
      },
      paper: { task: `Let A = {1, 2, 2, 3} and B = {2, 3, 4}. Write each result by hand.

| Operation | My answer |
|---|---|
| A UNION B | |
| A UNION ALL B | |
| A INTERSECT B | |
| A EXCEPT B | |
| B EXCEPT A | |

Then answer in one sentence: why is UNION slower than UNION ALL?` },
    },
  },
};
