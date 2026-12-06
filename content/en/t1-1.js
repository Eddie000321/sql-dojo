export default {
  track: { id: 't1', title: `Data Analyst`, blurb: `Window functions, dates, cohorts, funnels and sessions, plus the metric traps that make numbers wrong. Most analyst interviews and real-world queries live here.`, goal: `Graduation goal: solve one intermediate window-function problem (top-N per group, month-over-month change, running total) in 10 minutes without notes. Design retention and funnel queries step by step from a blank page. Explain in English, in one minute, why revenue doubled after you added a join.` },
  lessons: {
    'a01-window-rank': {
      read: `
### GROUP BY collapses rows. A window function does not.
[[GROUP BY]] **collapses** many rows into one row. A window function keeps every row. It **attaches** a value to each row, computed by looking at the related rows (the window).

~~~sql
func() OVER (PARTITION BY group_key ORDER BY sort_key)
~~~
- [[PARTITION BY]] sets which rows belong together in one group. If you leave it out, all rows form one group.
- [[ORDER BY]] sets the order inside the group. Ranking functions require it.

### Three ranking functions: they differ only in how they handle ties
Say the salaries are 150, 150 and 138.

| Function | Result | Tie handling |
|---|---|---|
| [[ROW_NUMBER()]] | 1, 2, 3 | Always a unique number (the order among tied rows is arbitrary) |
| [[RANK()]] | 1, 1, 3 | Tied rows share a rank, and the next rank is **skipped** |
| [[DENSE_RANK()]] | 1, 1, 2 | Tied rows share a rank, and no rank is skipped |

### The top-N per group pattern
Logically, the database computes window functions in the **SELECT step**. That is after WHERE, GROUP BY and HAVING are done. So you cannot use them directly in [[WHERE]]. Always write it in two steps.

~~~sql
WITH ranked AS (
  SELECT ..., row_number() OVER (PARTITION BY grp ORDER BY val DESC) AS rn
  FROM ...
)
SELECT * FROM ranked WHERE rn <= 3;
~~~

> Trap: with ROW_NUMBER, if there is a tie, the row that gets number 1 can change from run to run. Add a **tiebreaker** (for example id) to the ORDER BY to make the result deterministic.

> Common interview questions: "top 3 salaries per department", "the difference between RANK and DENSE_RANK", "the second highest salary".
`,
      steps: [
        { say: `A window function does not collapse rows. All 22 employees stay in the output, and the department average is attached next to each row. Predict how many rows GROUP BY would have returned.` },
        { say: `Now we compare the three ranking functions side by side. Look at the tied rows in the Engineering and Data departments. See how the three columns differ.` },
        { say: `Let's fail on purpose. We try to filter "top 2 per department" directly in WHERE. Predict why it fails.`, note: `Remember the error message "window functions are not allowed in WHERE". WHERE runs before window functions.` },
        { say: `We compute the rank first in a CTE. Then the outer query filters it. This is the standard form of top-N per group.` },
      ],
      problems: {
        'a01-p1': {
          prompt: `Find each employee's **salary rank within their department** (rnk). Tied salaries share a rank, and the next rank is skipped (RANK). Sort by department ascending, rank ascending, then name ascending.`,
          hints: [`rank() OVER (PARTITION BY … ORDER BY …)`, `The rank is per department, so use PARTITION BY dept. The highest salary is rank 1, so use ORDER BY salary DESC.`, `ORDER BY dept, rnk, name`],
          explain: `The ORDER BY inside the window (the ranking criterion) and the ORDER BY at the end of the query (the output order) are different things. You need both.`,
        },
        'a01-p2': {
          prompt: `Using **completed orders**, find the **top 2 products by revenue** in each category. Revenue is the sum of quantity × unit_price × (1 − discount_pct), rounded to 2 decimal places. rn is the revenue row number within the category (1, 2). Sort by category name, then rn.`,
          hints: [`CTE step 1: revenue per product (join order_items, orders, products and categories, then GROUP BY).`, `CTE step 2: row_number() OVER (PARTITION BY category ORDER BY revenue DESC) AS rn`, `Outer query: WHERE rn <= 2 ORDER BY category, rn`],
          explain: `It has three steps: aggregate, rank, then filter. A category with only one product returns just one row. Top-N means "at most N", not "exactly N".`,
        },
        'a01-p3': {
          prompt: `In each department, find **all** employees who earn the **second highest salary amount**. If several employees earn the same amount, include all of them. Sort by department, then name.`,
          hints: [`"Second highest amount" is about the order of amounts, not the number of people. Even if two people share first place, the next amount must be second.`, `dense_rank() does not skip ranks.`, `WHERE dense_rnk = 2`],
          explain: `"Nth highest value" problems call for DENSE_RANK. With ROW_NUMBER, only one of the tied employees survives. With RANK, second place disappears when two people tie for first. A department with only one employee does not appear in the result.`,
        },
      },
      paper: { task: `Fill in the three rankings by hand, ordering by score descending. For ROW_NUMBER, break ties by name.

| name | score | ROW_NUMBER | RANK | DENSE_RANK |
|---|---|---|---|---|
| A | 90 | | | |
| B | 85 | | | |
| C | 85 | | | |
| D | 80 | | | |
| E | 80 | | | |
| F | 80 | | | |
| G | 70 | | | |

Then cover the paper and write the skeleton of a "top 3 per group" query from memory (CTE + row_number + WHERE rn <= 3).
Finally, write one sentence: why can't you use a window function in WHERE?` },
    },
    'a02-lag-lead': {
      read: `
### Pull the previous row onto the same line
To answer "how much did it grow compared with last month?", this month's value and last month's value must be in the **same row**. People used to do this with a self-join. Now it takes one line.

| Function | Value it returns |
|---|---|
| [[LAG(x)]] | x from the **previous** row in the window order |
| [[LEAD(x)]] | x from the **next** row |
| [[LAG(x, 2)]] | x from two rows back |
| [[LAG(x, 1, 0)]] | 0 instead of NULL when there is no previous row |
| [[FIRST_VALUE(x)]] | x from the first row of the window (used for an index relative to a base period) |

### The growth rate formula
~~~sql
round(100.0 * (cur - prev) / prev, 1)     -- (current − previous) ÷ previous × 100
~~~
- The first row has no previous value, so its result is **NULL**. That is the correct answer. If you fill it with 0, you get an "infinite growth rate" or a meaningless difference.
- If the previous value can be 0, divide by [[NULLIF(prev, 0)]].

### Using the same window several times
~~~sql
SELECT lag(revenue) OVER w, lead(revenue) OVER w
FROM monthly
WINDOW w AS (ORDER BY month);
~~~

### Separate groups: PARTITION BY
Suppose you want to compare only inside a group, such as "the gap between a customer's consecutive orders". Then you must use [[PARTITION BY customer_id]]. If you forget it, you compare with **another customer's order**.

> Trap: LAG looks at the previous **row**, not the previous **month**. If a month has no data, you end up comparing with two months ago. The date lesson (generate_series) shows how to fill in empty periods.
`,
      steps: [
        { say: `First we aggregate to one row per month. Then LAG attaches last month's revenue next to it. Predict before you run it: what goes into prev_revenue for the first month?`, note: `The first month has no previous row, so the value is NULL.` },
        { say: `We compute the month-over-month (MoM) growth rate. We use the same window twice, so we gave it a name with the WINDOW clause.` },
        { say: `LEAD + PARTITION BY: for each order of customer 2, we look at how many days pass until the next order. date − date gives an integer (number of days).` },
        { say: `FIRST_VALUE builds an index where January = 100. Use it when you want to see how many times bigger a value is than a base period.` },
      ],
      problems: {
        'a02-p1': {
          prompt: `For **completed orders in 2024**, find the order count per month (orders) and the change from the previous month (diff = this month − last month). month is the first day of that month as a **date** type (cast the date_trunc result with ::date). The diff of the first month must be NULL. Sort by month.`,
          hints: [`CTE step 1: group by date_trunc('month', order_ts)::date and use count(*).`, `orders - lag(orders) OVER (ORDER BY month)`, `The first month has nothing to compare with, so leave it as NULL. Do not set the default value of lag to 0.`],
          explain: `Aggregate first, then apply LAG. If you fill the first month's change with 0 or with the whole order count, the reader of the report will mistake it for a real change.`,
        },
        'a02-p2': {
          prompt: `For **completed orders in 2024 and 2025**, find the revenue per quarter (revenue, 2 decimal places) and the growth rate versus the previous quarter (qoq_pct, in %, 1 decimal place). quarter is a string like 2024-Q1. The qoq_pct of the first quarter is NULL. Sort by quarter.`,
          hints: [`to_char(o.order_ts, 'YYYY"-Q"Q') builds the 2024-Q1 format.`, `Join order_items for revenue: the sum of quantity * unit_price * (1 - discount_pct).`, `round(100.0 * (revenue - lag(revenue) OVER w) / lag(revenue) OVER w, 1)`],
          explain: `When you build a period label as a string, choose a format that sorts in time order (YYYY-Qn, YYYY-MM). With a format like "Q1 2024", string sorting no longer matches time order.`,
        },
        'a02-p3': {
          prompt: `For each of customers 1 to 5, find the **average gap between consecutive orders** in days (1 decimal place). The gap is the difference between order dates (order_ts::date). Sort by customer number.`,
          hints: [`order_ts::date - lag(order_ts::date) OVER (…) is the gap in days from the previous order.`, `You must compare within each customer: PARTITION BY customer_id ORDER BY order_ts`, `Compute the gap in a CTE. Then in the outer query use GROUP BY customer_id and round(avg(gap_days), 1). avg skips NULL (the first order).`],
          explain: `To aggregate the result of a window function again, you need one more step with a CTE. If you forget PARTITION BY, you measure the gap against another customer's order.`,
        },
      },
      paper: { task: `Fill in the blanks of the table below by hand.

| month | revenue | LAG(revenue) | diff | growth % | LEAD(revenue) |
|---|---|---|---|---|---|
| Jan | 100 | | | | |
| Feb | 120 | | | | |
| Mar | 90 | | | | |
| Apr | 90 | | | | |
| May | 135 | | | | |

1. What goes into LAG on the first row and LEAD on the last row?
2. If the Mar row were missing entirely, what would LAG be for Apr? Can you still call that number "month over month"?
3. Cover the paper and write the MoM growth formula from memory.` },
    },
    'a03-window-frames': {
      read: `
### A frame is "from where to where, relative to the current row"
Inside a partition, you can narrow the range of rows used by the aggregate even more. This range is the **frame**.

~~~sql
sum(x) OVER (ORDER BY day
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)   -- running total
avg(x) OVER (ORDER BY day
             ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)           -- 7-row moving average
~~~

| Boundary | Meaning |
|---|---|
| UNBOUNDED PRECEDING | The first row of the partition |
| n PRECEDING / n FOLLOWING | n rows before / n rows after |
| CURRENT ROW | The current row |
| UNBOUNDED FOLLOWING | The last row of the partition |

### The default frame trap (knowledge that sets you apart in interviews)
If you leave out the frame:
- With **no** ORDER BY, the frame is the whole partition.
- With an ORDER BY, the frame is [[RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW]].

The problem is **RANGE**. ROWS counts physical rows. RANGE treats **rows with the same ORDER BY value (peers) as one block**. If two rows share the same date, both rows get the running total of the two combined.

| | ROWS | RANGE (default) |
|---|---|---|
| Based on | Number of rows | ORDER BY value |
| Tied rows | Accumulate one row at a time | All tied rows get the same value |

> Habit: for running totals and moving averages, **always write a ROWS frame explicitly**.

### The same trap in another form: LAST_VALUE
The default frame ends at the current row. So [[last_value(x)]] returns the **current row** (or its peers), not the "last row". You must write [[ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING]] explicitly.

### The start of a moving average
The first 6 rows of a 7-row moving average are computed with too few rows. To be safe, show the number of rows in the window too, with [[count(*) OVER (same frame)]].
`,
      steps: [
        { say: `This is the running total (YTD) of monthly revenue in 2025. We write the frame explicitly.` },
        { say: `We check the default frame (RANGE) trap with a small table. There are two rows with day = 2. Predict before you run it: what are the values of the two day = 2 rows in the default_frame column?`, note: `With the default frame, both rows with day = 2 show 60. RANGE treats tied rows as one block.` },
        { say: `This is the 7-day moving average of daily order counts. rows_in_window shows how many rows actually fell into the window. Check the first 6 days.` },
        { say: `The LAST_VALUE trap. In the Data department, we want to attach "the lowest-paid person" to every row. Predict which of the two columns is correct.`, note: `The default frame ends at the current row (and its peers). So default_frame effectively returns the row itself.` },
      ],
      problems: {
        'a03-p1': {
          prompt: `For **completed orders in 2025**, find the monthly revenue (revenue) and the cumulative revenue since the start of the year (ytd_revenue). Both use 2 decimal places. month is the first day of that month as a date. Sort by month.`,
          hints: [`Compute the monthly revenue in CTE step 1.`, `sum(revenue) OVER (ORDER BY month ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)`],
          explain: `Each month is unique, so the default frame gives the same result here. Still, the habit of writing ROWS will save you on data that has ties.`,
        },
        'a03-p2': {
          prompt: `For **October 2025**, find the daily order count (all statuses) and the **3-day moving average** (ma3: the average of the latest 3 rows including that day, 2 decimal places). Sort by date.`,
          hints: [`CTE step 1: group by order_ts::date and use count(*).`, `"3 rows including that day" means the 2 rows before it plus the current row.`, `avg(orders) OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)`],
          explain: `The frame of an N-day moving average is "N − 1 PRECEDING". The most common mistake is to write N PRECEDING, which averages N + 1 rows.`,
        },
        'a03-p3': {
          prompt: `Inside each department, order employees by salary descending (break ties by emp_id). Find the **running sum of salary, one person at a time** (running_salary). Also find what share of the department's total salary that running sum is (cum_pct, in %, 1 decimal place). Sort by department, salary descending, then emp_id.`,
          hints: [`Running sum: sum(salary) OVER (PARTITION BY dept ORDER BY salary DESC, emp_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)`, `Department total: sum(salary) OVER (PARTITION BY dept). With no ORDER BY, the frame is the whole partition.`, `There are ties. If you rely on the default frame (RANGE), tied employees get the same running value.`],
          explain: `One query can use two windows with different frames: one for the running sum (ROWS … CURRENT ROW) and one for the total (no ORDER BY). The last row of each department must have cum_pct = 100. Checking this yourself is a good habit.`,
        },
      },
      paper: { task: `Calculate the three columns by hand for the 5 rows below. The row order is exactly as written in the table (by day, then amount).

| day | amount | (a) running sum, ROWS | (b) running sum, default frame (RANGE) | (c) 3-row moving average |
|---|---|---|---|---|
| 1 | 10 | | | |
| 2 | 20 | | | |
| 2 | 30 | | | |
| 3 | 40 | | | |
| 4 | 50 | | | |

1. On which rows do (a) and (b) differ, and why?
2. How many rows did the first two rows of (c) average over?
3. Cover the paper and write the frame clause for a running sum and for a 7-day moving average from memory.` },
    },
    'a04-dates-series': {
      read: `
### Building time buckets
| Tool | Example input | Result |
|---|---|---|
| [[date_trunc('month', ts)]] | 2025-08-17 14:30 | 2025-08-01 00:00:00 (the start of that month) |
| [[ts::date]] | 2025-08-17 14:30 | 2025-08-17 |
| [[extract(dow FROM ts)]] | | 0 (Sunday) to 6 (Saturday) |
| [[to_char(ts, 'YYYY-MM')]] | | A string label |

Use [[date_trunc]] as the aggregation key. The result is a date type, so sorting and date arithmetic work as they are. Use [[to_char]] only at the end, for display.

### Date arithmetic
- [[date - date]] gives an integer (number of days).
- [[ts + interval '7 days']], [[date + 1]]
- End of month: [[date_trunc('month', d) + interval '1 month' - interval '1 day']]
- Filter a period with a half-open range: [[ts >= '2025-03-01' AND ts < '2025-04-01']]

> Trap: if you wrap a column in a function in the WHERE clause, as in [[date_trunc('month', order_ts) = '2025-03-01']], the database cannot use an index on that column. Writing a range condition keeps performance good too (we come back to this in the DBA track).

### Missing dates do not appear in GROUP BY
A day with 0 orders has no row in [[orders]]. So it **disappears completely** from a daily aggregate. The chart has gaps, the average is inflated, and LAG compares with the wrong day.

The fix: **build a calendar (a calendar spine) first, then LEFT JOIN to it**.

~~~sql
SELECT d::date AS day, count(o.order_id) AS orders
FROM generate_series(date '2024-03-01', date '2024-03-31', interval '1 day') AS d
LEFT JOIN orders o
  ON o.order_ts >= d AND o.order_ts < d + interval '1 day'
 AND o.channel = 'store'          -- right-table conditions go in ON!
GROUP BY 1;
~~~

The two LEFT JOIN rules from the basics track apply here unchanged. Use [[count(o.order_id)]], not [[count(*)]]. And put conditions on the right table in ON, not in WHERE.
`,
      steps: [
        { say: `We look side by side at how the date functions transform the same timestamp.` },
        { say: `Date arithmetic. Predict before you run it: what date do you get if you add one month to March 31?`, note: `April has no 31st, so the result is April 30. Be careful with month arithmetic at the end of a month.` },
        { say: `This is the daily order count for the store channel in March 2024. March has 31 days. Count how many rows the result has.`, note: `A day with no orders has no row at all. If you compute "average orders per day" from this result, the number comes out higher than the truth.` },
        { say: `We build a calendar with generate_series and LEFT JOIN to it. Now we get 31 rows, and the empty days show 0.` },
      ],
      problems: {
        'a04-p1': {
          prompt: `Count all orders **by day of week**. dow is an integer from 0 (Sunday) to 6 (Saturday). dow_name is an English abbreviation such as Sun or Mon (Dy in to_char). Sort by dow.`,
          hints: [`extract(dow FROM order_ts)::int`, `to_char(order_ts, 'Dy')`, `GROUP BY 1, 2 ORDER BY 1`],
          explain: `Sort by the number (dow) and display the name (dow_name). If you sort by the name, you get alphabetical order (Fri, Mon, Sat, and so on).`,
        },
        'a04-p2': {
          prompt: `For **March 2024** (31 days), find in one row the number of days with no **store channel** orders at all (zero_days) and the number of days with orders (active_days).`,
          hints: [`Build a 31-day calendar with generate_series and LEFT JOIN orders to it.`, `If you put the channel = 'store' condition in WHERE, the days with no orders disappear. Put it in ON.`, `Build the daily order count in a CTE. Then use count(*) FILTER (WHERE orders = 0) and count(*) FILTER (WHERE orders > 0).`],
          explain: `You cannot count what is missing using only the source table. You must first build the full list of what should exist (the calendar), then LEFT JOIN to it. Only then do the zeros appear. Check that the two numbers add up to 31.`,
        },
        'a04-p3': {
          prompt: `For the **store channel in March 2024**, return 31 rows with the daily order count (orders, 0 for empty days) and the running order count since the start of the month (running_orders). Sort by date.`,
          hints: [`Reuse the days CTE from the previous problem as it is.`, `sum(orders) OVER (ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)`],
          explain: `Fill the empty days first, then apply the window function. Then the running curve has no gaps, and moving averages and LAG also work correctly against the calendar.`,
        },
      },
      paper: { task: `1. Write the result of each expression by hand.

| Expression | My answer |
|---|---|
| date_trunc('month', timestamp '2025-08-17 14:30') | |
| date '2025-01-31' + interval '1 month' | |
| date '2025-03-01' - date '2025-02-01' | |
| date_trunc('week', date '2025-08-17')::date (a week starts on Monday) | |
| extract(quarter FROM date '2025-08-17') | |

2. Cover the paper and write the "fill in missing dates" pattern from memory: build a calendar with generate_series, then LEFT JOIN, then count(right_table_column).
3. In one sentence: why do the zero-count days disappear if you put a condition on the right table in WHERE?` },
    },
    'a05-cohort-retention': {
      read: `
### Cohorts and retention
- A **cohort** is a group of users who had the same "first experience" in the same period. For example, users who made their **first purchase** in January 2025.
- **Retention** is the share of that cohort who **did that action again** N months later.

One overall "repeat purchase rate" cannot tell you whether new customers are getting better. If you split users into cohorts, you can compare users who started at different times over the **same elapsed time**.

### The query always has 3 steps
~~~
1. Assign cohort    month of each user's first action        → (user_id, cohort_month)
2. Record activity  months each user was active (deduped)    → (user_id, active_month)
3. Join + elapsed   difference of the two months = month_number → users per cohort × month_number
~~~

Elapsed months are computed like this:
~~~sql
(extract(year  FROM age(active_month, cohort_month)) * 12
 + extract(month FROM age(active_month, cohort_month)))::int AS month_number
~~~

Retention rate = (number of users with month_number = N) ÷ (cohort size = number of users with month_number 0)

### Where analysts go wrong
- **Unit**: you count **users**, not events. In step 2, always remove duplicates by (user, month).
- **Definition of "active"**: if you define it as "any event", retention is close to 100% and tells you nothing. Define it as an action tied to business value, such as a purchase or use of a core feature.
- **Immature cohorts**: recent cohorts have not yet had N months to develop. If the data ends and you see 0, do not read it as "churn".
- Retention is not a survival curve where "once gone, always gone". A user can skip month 2 and come back in month 3, so the **value can go up again**.

> Common interview question: "How would you calculate monthly retention?" Explain the 3 steps above in words.
`,
      steps: [
        { say: `Step 1: assign cohorts. We find each user's first purchase month and look at the cohort sizes.` },
        { say: `Step 2: record activity. Even if a user buys several times in one month, there must be only one (user, month) row. DISTINCT does that job.` },
        { say: `Step 3: we join the two and compute the elapsed months (month_number). month_number = 0 is the very month of the first purchase.` },
        { say: `The retention matrix: cohorts become rows, and elapsed months become columns (a pivot). Think about why the later cells of the bottom (most recent) cohorts are 0.`, note: `The data ends in December 2025. So for late cohorts, cells that cannot be observed yet show 0. That is not churn. It means "not known yet".` },
        { say: `What happens if we change the definition of "active" from a purchase to "any event"? Predict m1_pct before you run it.`, note: `Almost everyone looks "retained". If the definition is loose, the metric always looks good and does not help anyone make a decision.` },
      ],
      problems: {
        'a05-p1': {
          prompt: `For each **first-purchase-month** cohort, find the cohort size (cohort_size), the number of users who **also purchased in the month after** their first purchase (retained_m1), and the retention rate (m1_pct, in %, 1 decimal place). Include only the cohorts from January to June 2025. cohort_month is the first day of that month as a date. Sort by cohort.`,
          hints: [`Step 1, first_purchase: date_trunc('month', min(event_time))::date per user (purchase events only).`, `Step 2, activity: SELECT DISTINCT user_id, month. The unit is (user, month), not event.`, `After the join, use count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '1 month')`],
          explain: `The activity table has one row per (user, month), so count(*) is the number of users. The denominator is always the cohort size (month 0).`,
        },
        'a05-p2': {
          prompt: `Find the retention curve of the **January 2025 first-purchase cohort** in a vertical layout. For each elapsed month (month_number) from 0 to 6, return the number of users who purchased in that month (users) and the ratio to the cohort size (pct, in %, 1 decimal place). Sort by month_number.`,
          hints: [`Join first_purchase and activity. Keep only the cohort with cohort_month = 2025-01-01.`, `month_number = (extract(year FROM age(active_month, cohort_month)) * 12 + extract(month FROM age(active_month, cohort_month)))::int`, `The denominator (cohort size) is users in the month_number = 0 row: first_value(count(*)) OVER (ORDER BY month_number)`],
          explain: `Window functions are computed after GROUP BY is done. So you can put a window on top of an aggregate result (count(*)). Month 0 is always 100%.`,
        },
      },
      paper: { task: `These are the purchase months of five users (1 = January, 2 = February, 3 = March).

| user | months with a purchase |
|---|---|
| A | 1, 2, 3 |
| B | 1, 3 |
| C | 1 |
| D | 2, 3 |
| E | 2 |

1. Write each user's cohort (first purchase month).
2. Fill in the table below by hand.

| cohort | month_number | users | pct |
|---|---|---|---|
| Jan | 0 | | |
| Jan | 1 | | |
| Jan | 2 | | |
| Feb | 0 | | |
| Feb | 1 | | |

3. Why is the month 2 retention of the January cohort **higher** than month 1?
4. Cover the paper and write the 3 steps of the retention query (assign cohort, record activity, join + elapsed time) together with the CTE names.` },
    },
  },
};
