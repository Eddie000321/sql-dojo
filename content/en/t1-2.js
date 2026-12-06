export default {
  lessons: {
    'a06-funnel': {
      read: `
### A funnel = ordered steps, counted by "people who reached each step"
Count **how many people reached** each step of [[view → add_to_cart → checkout → purchase]]. Then look at how many drop out between steps.

- **Step conversion rate** = this step ÷ the previous step → where do most people drop off?
- **Overall conversion rate** = last step ÷ first step

### First decision: what do you count? (the unit)
| Unit | What you count | Caution |
|---|---|---|
| Event | Number of rows | If one person views 10 times, that is 10. **Wrong for funnels** |
| User | count(DISTINCT user_id) | The longer the period, the higher the conversion rate |
| User-day, session | count(DISTINCT (user_id, day)) | Conversion "per visit" |

The same data gives very different conversion rates under different units. When you quote a number, always state the unit and the period.

### One query with conditional DISTINCT aggregates
~~~sql
SELECT count(DISTINCT user_id) FILTER (WHERE event_type = 'view')     AS viewed,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'purchase') AS purchased
FROM events
WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01';
~~~

### Loose funnel vs strict funnel
The query above only checks whether the user did that event at least once in the period (a loose funnel). To enforce the order, compute the **first time** of each step per user. Then compare them, for example [[t_cart >= t_view]] (a strict funnel).

> Traps: integer division in the ratio (multiply by 100.0), and looking only at the overall number instead of splitting by segment (device, channel). The problem usually hides in one segment.
`,
      steps: [
        { say: `Start with the difference between units. Put the number of events and the number of distinct users in March 2025 side by side. Which one should you use to draw the funnel?` },
        { say: `Build the funnel as one wide row with conditional DISTINCT aggregates.` },
        { say: `Reshape it into rows and compute the step conversion rate with LAG. array_position assigns the step order. See which step loses the most people.` },
        { say: `Split by segment. Compare the overall conversion rate per device. Predict before you run it: which device is highest?` },
        { say: `Strict funnel: compute the first time of each step per user, then compare the order. This uses the fact that count(t_view) counts only non-NULL values.` },
      ],
      problems: {
        'a06-p1': {
          prompt: `Build the **funnel per device** for **June 2025**. Each step is the number of **distinct users** who did that event. Order by device name.`,
          hints: [`count(DISTINCT user_id) FILTER (WHERE event_type = 'view')`, `Use the same expression for each of the four steps, and GROUP BY device.`, `Period: event_time >= '2025-06-01' AND event_time < '2025-07-01'`],
          explain: `A funnel is a pivot plus DISTINCT. The first sanity check is that the numbers shrink from left to right.`,
        },
        'a06-p2': {
          prompt: `Build the overall funnel for **June 2025** in long form (one row per step). step_no is 1 (view) to 4 (purchase). users is the number of distinct users. step_conv_pct is the conversion rate **from the previous step** (%, one decimal place, NULL for the first step). Order by step_no.`,
          hints: [`Make the step number with array_position(array['view','add_to_cart','checkout','purchase'], event_type). A CASE expression also works.`, `In a CTE, compute count(DISTINCT user_id) per event_type.`, `round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1)`],
          explain: `The step with the lowest conversion rate is the "biggest drop-off point". The long form with LAG has one advantage: you do not need to change the query when the number of steps changes.`,
        },
        'a06-p3': {
          prompt: `Change the unit to the **user-day** (one user on one day). For **June 2025**, return one row with the number of user-days with a view (view_days), the number of user-days with a purchase (purchase_days), and their ratio (conv_pct, %, one decimal place).`,
          hints: [`In PostgreSQL you can count a combination of several columns with count(DISTINCT (a, b)).`, `count(DISTINCT (user_id, event_time::date)) FILTER (WHERE event_type = 'view')`, `Multiply by 100.0 to avoid integer division.`],
          explain: `This is the same June data, but the user-day conversion rate is very different from the user conversion rate in the previous problem. A statement like "the conversion rate is X%" means nothing without a unit and a period.`,
        },
      },
      paper: { task: `This is the event log of four users (in time order).

| user | events |
|---|---|
| U1 | view, view, add_to_cart, checkout, purchase |
| U2 | view, add_to_cart |
| U3 | view, view, view |
| U4 | view, add_to_cart, checkout |

1. Fill in the table below by hand.

| step | events (row count) | users (distinct users) | step conversion rate (based on users) |
|---|---|---|---|
| view | | | – |
| add_to_cart | | | |
| checkout | | | |
| purchase | | | |

2. What is the "view → add_to_cart conversion rate" if you use event counts? Why is it different from the user-based rate?
3. Which step is the biggest drop-off point?` },
    },
    'a07-sessions-islands': {
      read: `
### Two problems, one idea
- **Sessionization**: The log has no session ID. You build one with a rule: "after more than 30 minutes of silence, start a new session."
- **Gaps and islands**: Find blocks (islands) of consecutive dates or numbers. Example: a streak of consecutive login days.

Both are problems of **building a group key whose value changes at each break**, then using GROUP BY on that key.

### Sessionization in 3 steps
~~~
1. Use LAG to get the previous event time          (per user: PARTITION BY user_id)
2. If gap > 30 minutes or it is the first event, is_new = 1, otherwise 0
3. The running sum of is_new = the session number
~~~

| time | gap | is_new | running sum = session_no |
|---|---|---|---|
| 10:00 | – | 1 | 1 |
| 10:10 | 10 min | 0 | 1 |
| 10:50 | 40 min | 1 | 2 |
| 11:05 | 15 min | 0 | 2 |

For the first event, LAG is NULL, so the comparison is also NULL. If you write [[CASE WHEN gap <= 30 min THEN 0 ELSE 1 END]], the NULL falls into ELSE and becomes 1 naturally.

### Islands: date minus row_number
If you number consecutive dates, the date grows by 1 and the row number grows by 1. So **the difference stays constant**. When a day is skipped, the difference changes.

| day | rn | day − rn |
|---|---|---|
| 1 | 1 | 0 |
| 2 | 2 | 0 |
| 3 | 3 | 0 |
| 5 | 4 | 1 |
| 6 | 5 | 1 |

Rows with the same [[day − rn]] form one island. Use GROUP BY on this value to get the start date, the end date and the length.

> Trap 1: You must do this per user. If you forget PARTITION BY user_id, you will chain events from different people.
> Trap 2: The islands technique works **only when there is one row per day**. First build (user, date) pairs with DISTINCT.
`,
      steps: [
        { say: `Step 1: For user 300, attach the gap from the previous event to each event. A large gap marks a session boundary.` },
        { say: `Steps 2 and 3: The new-session flag (is_new) and its running sum (session_no). Predict before you run it: is is_new 0 or 1 in the first row?`, note: `In the first row, LAG is NULL, so the comparison is NULL, so it goes to ELSE and becomes 1.` },
        { say: `Group by session number to get a session table: start time, number of events, and length.` },
        { say: `Now islands. For user 20, number the active days and subtract the number from the date. Days with the same island_key form one consecutive range.` },
        { say: `Group by island_key to get the consecutive activity ranges (streaks).` },
      ],
      problems: {
        'a07-p1': {
          prompt: `Sessionize the events of **user 300** with a 30-minute rule. Then summarize in one row: the number of sessions (sessions), the average number of events per session (avg_events, two decimal places), and the number of sessions that contain a purchase event (purchase_sessions).`,
          hints: [`Reuse the flagged → sessions CTEs from the walkthrough, and add one more CTE that aggregates per session.`, `Per session: count(*) AS events, bool_or(event_type = 'purchase') AS has_purchase`, `Last step: count(*), round(avg(events), 2), count(*) FILTER (WHERE has_purchase)`],
          explain: `The grain changes three times: event, session, summary. If you can say what one row means in each CTE, you will not get lost even in a long query.`,
        },
        'a07-p2': {
          prompt: `Sessionize the events of **all users** with a 30-minute rule. For each **month in which the session started**, return the number of sessions (sessions) and the average number of events per session (avg_events, two decimal places). month is the date of the first day of that month. Order by month.`,
          hints: [`This time there are many users. Both LAG and the running sum need PARTITION BY user_id.`, `The session key is (user_id, session_no). GROUP BY these two and compute min(event_time) and count(*).`, `Last step: group by date_trunc('month', started_at)::date and compute count(*), round(avg(events), 2)`],
          explain: `Without PARTITION BY user_id, events from different users get mixed in time order. You then get long, wrong sessions that chain one user's events to another's. If you see an absurdly low session count and an abnormally high number of events per session, suspect this.`,
        },
        'a07-p3': {
          prompt: `For **user 1**, find the 3 longest **streaks of consecutive active days** (ranges with events on every day and no gaps). Order by length (days) descending, then by earlier start date.`,
          hints: [`First make one row per day with SELECT DISTINCT event_time::date AS day.`, `day - (row_number() OVER (ORDER BY day))::int is the island key.`, `GROUP BY that key and compute min(day), max(day), count(*). ORDER BY days DESC, streak_start LIMIT 3`],
          explain: `A day can have many events, so you must reduce to distinct dates first. Otherwise the same date gets several row numbers, day − rn changes every row, and the islands shatter.`,
        },
      },
      paper: { task: `**A. Islands** — The days on which a user logged in are 1, 2, 3, 5, 6 and 9.

| day | rn | day − rn |
|---|---|---|
| 1 | | |
| 2 | | |
| 3 | | |
| 5 | | |
| 6 | | |
| 9 | | |

How many consecutive ranges are there? How many days long is the longest one?

**B. Sessionization** — These are the event times of one user. Fill in the table with the 30-minute rule.

| time | gap from previous | is_new | session_no |
|---|---|---|---|
| 10:00 | | | |
| 10:10 | | | |
| 10:50 | | | |
| 11:05 | | | |
| 13:00 | | | |

**C.** In one sentence: what idea do the two techniques share?` },
    },
    'a08-percentiles': {
      read: `
### The average lies
Order amounts, income and response times have a **long right tail**. A few large values pull the average up. The "average order amount" is bigger than most orders. So analysts report the **median** and percentiles (p90, p95) together with the mean.

### Ordered-set aggregates
~~~sql
percentile_cont(0.5) WITHIN GROUP (ORDER BY total)   -- median
percentile_cont(0.9) WITHIN GROUP (ORDER BY total)   -- p90
~~~

| Function | Meaning |
|---|---|
| [[percentile_cont(p)]] | Continuous: **interpolates** between two values (median of 10 and 20 = 15) |
| [[percentile_disc(p)]] | Discrete: picks one of the values that actually exist |
| [[mode()]] | The most frequent value |

> PostgreSQL trap: [[percentile_cont]] returns double precision, but [[round(value, 2)]] accepts only numeric. Convert with [[::numeric]] first, then round.

### NTILE: split into groups of equal size
[[ntile(4) OVER (ORDER BY revenue DESC)]] splits the rows in order into 4 groups and numbers them 1 to 4 (quartiles). Use it for customer tiers, or for "what percent of revenue comes from the top 10% of customers?". The basis is the **number of rows**, not the range of values.

### width_bucket: equal-width ranges (a histogram)
[[width_bucket(x, 0, 5000, 10)]] splits 0 to 5000 into 10 buckets and returns the bucket number of x.
- A value below the lower bound goes to bucket **0**. A value at or above the upper bound goes to bucket **n+1** (the overflow bucket).
- A bucket with no values has no row in the result (GROUP BY does not create missing groups).

| | NTILE | width_bucket |
|---|---|---|
| What it makes equal | **Rows** per group | The **width** of each range |
| Use | Tiers, quantiles | Histograms, the shape of a distribution |

> Common interview questions: "Why do you report the median instead of the mean?" and "Compute the median without a percentile function" (find the middle row with ROW_NUMBER).
`,
      steps: [
        { say: `This shows the mean, median, p90 and maximum of completed order amounts. Predict before you run it: which is larger, the mean or the median?`, note: `The mean is much larger than the median. A few large orders pull the mean up.` },
        { say: `Let's make a mistake on purpose. What happens if you round without the ::numeric cast?`, note: `This is one of the most common errors in PostgreSQL: "function round(double precision, integer) does not exist". The fix is ::numeric.` },
        { say: `The difference between cont and disc. There are 22 employees (an even number), so there are two middle values. See how the two results differ.` },
        { say: `Use NTILE to split customers into revenue quartiles. Then see what percent of total revenue each quartile makes up. Predict the share of quartile 1 (the top 25%).` },
        { say: `Draw a histogram of order amounts with width_bucket. Bucket 11 is the overflow bucket for values of 5000 or more.` },
      ],
      problems: {
        'a08-p1': {
          prompt: `For the order amount of **completed orders** (the sum of line revenue), return the number of orders (orders), the mean (mean), the median (median) and the 90th percentile (p90) per channel. Round all amounts to two decimal places. Order by channel name.`,
          hints: [`CTE: the amount per order (order_id, channel, total).`, `percentile_cont(0.5) WITHIN GROUP (ORDER BY total)`, `To round, convert with ::numeric: round(percentile_cont(…) WITHIN GROUP (ORDER BY total)::numeric, 2)`],
          explain: `Ordered-set aggregates also work with GROUP BY, like normal aggregate functions. If you report only the mean, you cannot tell whether the difference between channels comes from "typical orders" or from "a few large orders".`,
        },
        'a08-p2': {
          prompt: `Split customers into **deciles** by completed order revenue (decile 1 = the top 10% by revenue). For each decile, return the number of customers (customers), the minimum revenue in that decile (min_revenue, two decimal places) and its share of total revenue (share_pct, %, one decimal place). Order by decile.`,
          hints: [`CTE 1: revenue per customer.`, `CTE 2: ntile(10) OVER (ORDER BY revenue DESC) AS decile`, `The denominator of the share is the grand total: sum(sum(revenue)) OVER (). This is a window function on top of an aggregate result.`],
          explain: `You can see at a glance how much revenue the top 10% of customers produce (the Pareto principle). When you report this, also say that customers with no completed orders are not in customer_rev, so they are not in any decile.`,
        },
        'a08-p3': {
          prompt: `Build a histogram of employee salaries. Split the range from 50,000 (inclusive) to 250,000 (exclusive) into **4 buckets** of width 50,000: width_bucket(salary, 50000, 250000, 4). Return the bucket number, the start of the range (range_from = 50000 + (bucket − 1) × 50000) and the number of employees (employees). Order by bucket.`,
          hints: [`width_bucket(salary, 50000, 250000, 4) AS bucket`, `GROUP BY 1 ORDER BY 1`, `Check whether some bucket numbers are missing, and whether some are larger than 4.`],
          explain: `Check two things. First, bucket 4 (200,000 to 250,000) has nobody, so it has no row. Second, a value exactly equal to the upper bound, 250,000, is outside the range, so it goes to bucket 5 (the overflow bucket). If you miss empty buckets and the overflow bucket when you draw a histogram, you will misread the distribution.`,
        },
      },
      paper: { task: `1. Compute the mean and the median of the five values 10, 20, 30, 40, 1000 by hand. Which one describes the "typical value" better?
2. For the four values 10, 20, 30, 40, compute percentile_cont(0.5) and percentile_disc(0.5).
3. If you apply ntile(3) OVER (ORDER BY x) to 7 rows numbered 1 to 7, what number does each row get? (Notice how the group sizes are split.)
4. Which bucket does width_bucket(37, 0, 100, 4) return?
5. In one sentence: what is the difference between NTILE and width_bucket?` },
    },
    'a09-dedup-latest': {
      read: `
### Two names for the same problem
- "The **most recent** order for each customer"
- "The same order number was loaded several times. Keep **only one**."

Both are problems of **picking one row per group by a rule**.

### Why GROUP BY + max() does not work
[[SELECT customer_id, max(order_ts)]] gives you the latest **time**. It does not give you the **other columns** of that order (status, channel). An aggregate computes a value. It does not pick a row.

### Method 1: ROW_NUMBER (works in any database)
~~~sql
WITH ranked AS (
  SELECT *, row_number() OVER (PARTITION BY key ORDER BY ts DESC, id DESC) AS rn
  FROM t
)
SELECT * FROM ranked WHERE rn = 1;
~~~

### Method 2: DISTINCT ON (PostgreSQL only, shorter)
~~~sql
SELECT DISTINCT ON (key) *
FROM t
ORDER BY key, ts DESC, id DESC;
~~~
[[DISTINCT ON (key)]] keeps only the **first row in ORDER BY order** among rows with the same key. Rule: ORDER BY must **start with** the same expressions as DISTINCT ON.

### What you must do
- **Tiebreaker**: If two rows have the same time, which one survives can change from run to run. Add a unique column (id) at the end of ORDER BY.
- **Key normalization**: 'a-1010' and 'A-1010', or values with leading or trailing spaces, count as different keys. Normalize with [[upper(trim(key))]] before you decide what is a duplicate.
- [[SELECT DISTINCT]] removes rows only when the **whole row** is the same. If the load time differs, the rows are not seen as duplicates.

> When you really delete from a table: [[DELETE FROM t WHERE id IN (SELECT id FROM ranked WHERE rn > 1)]]. Make it a habit to run SELECT count(*) with the same condition before you delete.
`,
      steps: [
        { say: `First, check whether there are duplicates. "Keys with a count greater than 1" is the basic query for finding duplicates.` },
        { say: `Expand the rows of the duplicated order numbers. rn = 1 is the row to keep. The amount of A-1002 was corrected later, and A-1014 arrived twice at the same time.` },
        { say: `Let's make a mistake on purpose. This tries to fetch "the amount of the latest row" with GROUP BY and max().`, note: `amount_text can have several values in the group, so the query cannot decide which one to show. An aggregate does not "pick" a row.` },
        { say: `Use DISTINCT ON to keep only the latest row per order number. Notice that ORDER BY starts with the DISTINCT ON column.` },
        { say: `Apply the same technique to a big table: the most recent order for each customer.` },
      ],
      problems: {
        'a09-p1': {
          prompt: `Remove the duplicates in [[raw_orders_feed]]. Exclude rows where order_ref is NULL. **Normalize order_ref to upper case** (upper). Among rows with the same order_ref, keep **only one**: the row with the latest loaded_at (if tied, the row with the larger raw_id). Order by order_ref.`,
          hints: [`PARTITION BY upper(order_ref): group by the normalized key.`, `row_number() OVER (PARTITION BY upper(order_ref) ORDER BY loaded_at DESC, raw_id DESC) AS rn`, `In the outer query, WHERE rn = 1. (You can also solve it with DISTINCT ON (upper(order_ref)).)`],
          explain: `Deduplication is "normalize the key, number the rows, keep rn = 1". SELECT DISTINCT removes rows only when the whole row is equal, so duplicates with a different raw_id or load time stay.`,
        },
        'a09-p2': {
          prompt: `For each customer with customer_id of 20 or less, return their **most recent completed order**. If the times are tied, take the larger order_id. Order by customer number.`,
          hints: [`DISTINCT ON (customer_id) … ORDER BY customer_id, order_ts DESC, order_id DESC`, `Put the filters (status = 'completed', customer_id <= 20) in WHERE. The filter runs first, and then you pick the latest row among what is left.`, `A customer with no completed orders does not appear in the result.`],
          explain: `"Pick the latest order, then check whether it is completed" and "pick the latest among the completed orders" are different questions. If you put the condition in WHERE, you answer the second one. Read the question exactly before you write the query.`,
        },
        'a09-p3': {
          prompt: `For each customer, compare the **channel of the first order** with the **channel of the most recent order**. Return in one row the number of customers with 2 or more orders (multi_order_customers), and among them the number whose first channel and latest channel are **different** (changed). (If the times are tied, order by order_id.)`,
          hints: [`Number the rows twice in the same partition: ascending (rn_first) and descending (rn_last).`, `max(channel) FILTER (WHERE rn_first = 1) AS first_channel, max(channel) FILTER (WHERE rn_last = 1) AS last_channel: fold them into one row per customer.`, `Last step: count(*) FILTER (WHERE n >= 2), count(*) FILTER (WHERE n >= 2 AND first_channel <> last_channel)`],
          explain: `To get the "first row" and the "last row" together, use two ROW_NUMBERs with opposite sort directions. If you fold them into one row per customer with conditional aggregates (FILTER), you can compare the two values side by side.`,
        },
      },
      paper: { task: `This is a subscription change history. You want the **most recent row** for each user (ts descending, then id descending if tied).

| id | user | ts | plan |
|---|---|---|---|
| 1 | A | 09:00 | free |
| 2 | A | 11:00 | pro |
| 3 | B | 10:00 | free |
| 4 | A | 11:00 | team |
| 5 | B | 08:00 | pro |

1. Write the rn (row_number) of each row by hand, and circle the rows you keep (rn = 1).
2. What can happen for user A if there is no tiebreaker (id DESC)?
3. Cover the paper and write the same query in two ways: with ROW_NUMBER and with DISTINCT ON.
4. In one sentence: why can GROUP BY user + max(ts) alone not give you the plan?` },
    },
    'a10-metric-traps': {
      read: `
### Trap 1: fan-out, where a join inflates the rows
Suppose one order has 3 item lines and 2 payments. If you join all three tables at once, the result has **3 × 2 = 6 rows**. If you then run [[sum(payment.amount)]], each payment amount is added 3 times. [[sum(line revenue)]] adds each line 2 times.

You get no error. You get a **plausible but large number**. That makes it the most dangerous kind of bug.

**Rule: aggregate the child tables to the parent's grain first, then join.**

~~~sql
WITH items AS (SELECT order_id, sum(...) AS items_total FROM order_items GROUP BY order_id),
     pays  AS (SELECT order_id, sum(amount) AS paid   FROM payments    GROUP BY order_id)
SELECT ...
FROM orders o
JOIN items USING (order_id)     -- 1:1
JOIN pays  USING (order_id);    -- 1:1
~~~

How to diagnose it: compare [[count(*)]] and [[count(DISTINCT order_id)]] before and after the join. If they differ, you have fan-out.

> Do not cover it up with [[sum(DISTINCT amount)]] or SELECT DISTINCT. That also removes normal rows that happen to have the same amount, so this time the result is too **small**.

### Trap 2: the average of averages
If you average three per-channel average order amounts, you do **not** get the overall average. It gives the same weight to a channel with 100 orders and a channel with 10,000 orders. Compute the overall average again from the original rows, or use [[sum(total) / sum(count)]]. The same is true for ratios (conversion rate, cancel rate).

### Subtotals and a grand total in one query: ROLLUP / GROUPING SETS
~~~sql
GROUP BY ROLLUP (channel)                    -- per channel + grand total
GROUP BY ROLLUP (channel, status)            -- (channel, status) + channel subtotals + grand total
GROUP BY GROUPING SETS ((channel), (status), ())   -- only the combinations you want
~~~
- In a subtotal row, the columns that are not grouped appear as **NULL**. Add a label with [[coalesce(channel, 'ALL')]].
- [[grouping(channel)]] is 1 when the row is a subtotal row. Use it to sort (subtotals at the bottom) and to tell them apart from data that is NULL in the source.
- Subtotals are **aggregated again from the original rows**, so they do not have the average-of-averages trap.

### Checklist before you publish a number
1. What is one row in each table (the grain)?
2. Is each join 1:1 or 1:N?
3. Does the total match a number you trust (the sum of the source table alone)?
`,
      steps: [
        { say: `First, get the "true number" as a reference: the total of captured (approved) payment amounts. Remember this number.` },
        { say: `Now join orders, order items and payments all at once and compute the same total. Predict before you run it: will the number be the same, larger or smaller?`, note: `It became several times larger. There is no error message. This is fan-out.` },
        { say: `Look at the cause with one order. Pick one order with split payments and expand its join result. How many times is the same payment amount repeated?`, note: `You get line count × payment count rows, and the same payment amount repeats once per line. Split payments often have two equal amounts, so if you "fix" it with sum(DISTINCT amount), one normal payment disappears completely this time.` },
        { say: `Fix it. Aggregate the child tables to the order level first, then join 1:1. Check that paid equals the number from step 1.` },
        { say: `The average of averages and ROLLUP. In one query, get the average order amount per line count of the order (the basket size) plus the overall (ALL) row. Then compute the "average of the group averages" and the "average weighted by order count" side by side. Predict before you run it: which of the two equals the ALL row?`, note: `Only the weighted average matches the ALL row. The average of averages gives the same weight to groups with few orders (big orders with many lines), so it overestimates the overall average.` },
      ],
      problems: {
        'a10-p1': {
          prompt: `For **completed orders**, return per channel the number of orders (orders), the total item amount (items_total) and the total paid amount (paid). Round amounts to two decimal places. There must be no fan-out. Order by channel name.`,
          hints: [`Make two CTEs that aggregate order_items and payments by order_id first.`, `Then join both CTEs to orders (both are 1:1).`, `Sanity check: paid should be larger than items_total only by the shipping fee. If they differ by several times, you have fan-out.`],
          explain: `If you aggregate before the join, each order is exactly one row. So count(*) is the number of orders, and the totals are not inflated. If you join directly and only fix the count with count(DISTINCT), you just hide the error in the totals.`,
        },
        'a10-p2': {
          prompt: `For **completed orders**, return per country (the customer's country) the number of orders (orders) and the average order amount (avg_order_value, two decimal places). Add a row for the overall result (country = 'ALL') at the bottom. Order by country code, with ALL last.`,
          hints: [`CTE: the amount per order and the customer's country (one row = one order).`, `GROUP BY ROLLUP (country) and coalesce(country, 'ALL')`, `ORDER BY grouping(country), country: the subtotal row (grouping = 1) goes to the bottom.`],
          explain: `The overall row from ROLLUP is averaged again from the original orders, so it is the correct average, weighted by order count. If you average the five country averages, countries with few orders are over-represented.`,
        },
        'a10-p3': {
          prompt: `Count the **orders of 2025** (all statuses) at three levels in one query: per (channel, status) combination, a subtotal per channel, and a grand total. In the subtotal and total rows, fill the empty cells with 'ALL'. Row order does not matter.`,
          hints: [`GROUP BY ROLLUP (channel, status) makes three levels: (channel, status), (channel), ().`, `coalesce(channel, 'ALL'), coalesce(status, 'ALL')`, `Period: order_ts >= '2025-01-01' AND order_ts < '2026-01-01'`],
          explain: `ROLLUP (a, b) folds hierarchically from the right: (a, b) → (a) → (). If you also want subtotals per status, use CUBE (a, b), or list the combinations yourself with GROUPING SETS. This is shorter than three UNION ALLs, and it reads the table only once.`,
        },
      },
      paper: { task: `**A. Fan-out** — Order O1 has 2 item lines and 2 payments.

| items: order | amount |
|---|---|
| O1 | 10 |
| O1 | 20 |

| pays: order | amount |
|---|---|
| O1 | 15 |
| O1 | 15 |

1. Write all the rows of the result of items JOIN pays ON order. How many rows are there?
2. In that result, compute sum(items.amount) and sum(pays.amount). Compare them with the true values (30, 30).
3. If you "fix" it with sum(DISTINCT pays.amount), what is the payment total? Why is that also wrong?

**B. Average of averages** — Channel A: 2 orders, average 100. Channel B: 8 orders, average 50.

4. What is the average of the two averages? What is the true average of all 10 orders?
5. Cover the paper and write the "aggregate first, then join" pattern (two CTEs plus a join) from memory.` },
    },
  },
};
