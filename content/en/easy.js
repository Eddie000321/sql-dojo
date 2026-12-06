export default {
  // the small pattern badge on each easy problem (keys are the Korean source strings)
  patterns: {
    '계산 컬럼 · 별칭': 'Computed column · alias',
    'NULL 함정': 'NULL trap',
    '집계 함수': 'Aggregate functions',
    'count(*) 와 count(컬럼)': 'count(*) vs count(column)',
    '연결 테이블 · JOIN 두 번': 'Junction table · two JOINs',
    '값 하나를 돌려주는 서브쿼리': 'Scalar subquery',
    '상관 서브쿼리': 'Correlated subquery',
    '최댓값 아래의 최댓값': 'Max below the max',
    '조건부 집계': 'Conditional aggregation',
    '비율 · 정수 나눗셈': 'Ratio · integer division',
    '중복 제거': 'Deduplication',
    '날짜 범위': 'Date range',
    '누적 합': 'Running total',
  },
  groups: {
    g1: { tip: `Pull only the rows and columns you want from one table. WHERE filters rows, ORDER BY sorts them, and LIMIT cuts the result short.` },
    g2: { tip: `NULL is not zero and not an empty string. It means "unknown". Comparing with it gives neither true nor false, so rows disappear without any warning.` },
    g3: { tip: `When you see the word "per" or "by", think GROUP BY. It collapses many rows into one summary row.` },
    g4: { tip: `A JOIN follows the FK arrow between tables. First find which column points to which column.` },
    g5: { tip: `These problems ask for "never did X" or "did X at least once". They are the most common type in interviews.` },
    g6: { tip: `Use the same table twice, or put a small query inside a query. Run the inner query on its own first. It makes the problem easier.` },
    g7: { tip: `CASE is the if statement of SQL. Combine it with an aggregate function to count several conditions side by side in one GROUP BY.` },
    g8: { tip: `Find duplicates, remove them, and combine or subtract two results.` },
    g9: { tip: `Filter by a time range and group by month. Half of all analytics queries are about dates.` },
    g10: { tip: `GROUP BY reduces the number of rows. A window function keeps every row and adds a calculated value next to it. This is a preview of the analyst track.` },
  },
  problems: {
    z01: {
      prompt: `Return the name and price of every menu item that costs **5000 or more**. Sort by price from high to low. If prices are equal, sort by name in ascending order.`,
      hints: [`The condition is [[WHERE price >= 5000]]`, `With two sort keys, separate them with a comma: [[ORDER BY price DESC, name]]`],
      explain: `WHERE filters the rows first. Then ORDER BY sorts the remaining rows. DESC applies only to the one column right before it.`,
    },
    z02: {
      prompt: `Return the names of menu items whose category is **coffee or tea** and that are **not sold out** (sold_out is false). Sort by name in ascending order.`,
      hints: [`To test for one of several values, use [[category IN ('coffee', 'tea')]]`, `A boolean column can be used directly as a condition, like [[NOT sold_out]].`],
      explain: `IN is a short form of several ORs. If you mix OR and AND, AND binds first, so without parentheses you get the wrong result. Using IN avoids that mistake.`,
    },
    z03: {
      prompt: `Among menu items whose name contains **'라떼'**, return only the **2** with the lowest price. If prices are equal, sort by name in ascending order.`,
      hints: [`For a partial match, use [[name LIKE '%라떼%']]. The % sign means zero or more of any character.`, `For the top N rows, add [[LIMIT N]] after ORDER BY.`],
      explain: `LIMIT is applied after sorting is done. If there are ties, you must list all the sort keys so the result is the same every time.`,
    },
    z04: {
      prompt: `For menu items that are not sold out, return the name, the original price, and the **price with a 10% discount** (sale_price).`,
      hints: [`You can calculate inside SELECT: [[price * 0.9]]`, `Give the calculated column a name with [[AS sale_price]].`],
      explain: `SELECT can return calculated values, not just raw columns. Use AS to give the value a name (an alias). The original table does not change.`,
    },
    z05: {
      prompt: `Return the id and name of members who have **no phone number** (phone) on record.`,
      hints: [`You cannot compare NULL with =. Run [[phone = NULL]] first and see that it returns 0 rows.`, `[[WHERE phone IS NULL]]`],
      explain: `NULL means "unknown". So phone = NULL is neither true nor false. It is UNKNOWN, and WHERE drops such rows. That is why SQL has the special syntax IS NULL.`,
    },
    z06: {
      prompt: `Return the name and phone of all members. If a member has no phone number, show **'미등록'** instead. The output columns must be named name and phone.`,
      hints: [`[[COALESCE(a, b)]] returns b when a is NULL.`, `[[COALESCE(phone, '미등록') AS phone]]`],
      explain: `COALESCE returns the first value in its list that is not NULL. It is the most common way to fill empty cells with a default value in a report.`,
    },
    z07: {
      prompt: `Return the names of members whose referrer (referrer_id) is **not member 2**. You must **include members who have no referrer**.`,
      hints: [`If you write only [[WHERE referrer_id <> 2]], members whose referrer is NULL are dropped. Run it first and check how many rows you get.`, `Add [[OR referrer_id IS NULL]], or use [[referrer_id IS DISTINCT FROM 2]].`],
      explain: `The result of NULL <> 2 is UNKNOWN, not TRUE. When you ask for "not equal", rows with NULL silently disappear, so you must handle them yourself. IS DISTINCT FROM compares NULL like an ordinary value.`,
    },
    z08: {
      prompt: `Summarize the whole sales table in **one row**: the number of sales (orders), the total amount (total), and the average amount (avg_amount, rounded to an integer).`,
      hints: [`[[count(*)]], [[sum(amount)]], [[avg(amount)]]`, `To round, use [[round(avg(amount))]]`],
      explain: `If you use an aggregate function without GROUP BY, the whole table becomes one group. So the result is always one row.`,
    },
    z09: {
      prompt: `Return the total amount (total) per store (store). Sort by total from high to low.`,
      hints: [`The problem says "per store", so use [[GROUP BY store]]`, `SELECT can contain only the columns used in GROUP BY and aggregate functions.`],
      explain: `GROUP BY store puts the rows of the same store into one group. Then sum is calculated once for each group. The number of result rows equals the number of groups.`,
    },
    z10: {
      prompt: `Return the stores that have **3 or more** sales, with their number of sales (orders). Sort by store name in ascending order.`,
      hints: [`A condition on an aggregate result goes in HAVING, not in WHERE.`, `[[HAVING count(*) >= 3]]`],
      explain: `WHERE filters rows before the groups are built. HAVING filters groups after they are built. A condition like count(*) needs the groups to exist, so it can only go in HAVING.`,
    },
    z11: {
      prompt: `For each class (class), return the **number of students** (students) and the **number of students who submitted a score** (submitted). A NULL score means not submitted. Sort by class name in ascending order.`,
      hints: [`[[count(*)]] counts rows.`, `[[count(score)]] counts only the rows where score is not NULL.`],
      explain: `The difference between count(*) and count(column) is NULL. Aggregate functions skip NULL. You can use this to count only the rows that have a value.`,
    },
    z12: {
      prompt: `For each store, return how many **different items** (item) were sold (items).`,
      hints: [`If the same item was sold many times, count it only once.`, `[[count(DISTINCT item)]]`],
      explain: `count(item) counts the number of sales. count(DISTINCT item) counts the number of different items. When a question asks "how many people" or "how many kinds", you need DISTINCT.`,
    },
    z13: {
      prompt: `Return the name of each employee (employee) who has a department, together with the department name (department).`,
      hints: [`employees.dept_id points to departments.id.`, `[[FROM employees e JOIN departments d ON d.id = e.dept_id]]`, `Both tables have a name column. Tell them apart with e.name and d.name, and give each a name with AS.`],
      explain: `A JOIN pairs up rows where the FK value equals the PK value. An INNER JOIN keeps only the rows that have a match. So '강대표', who has no department, is not in the result.`,
    },
    z14: {
      prompt: `Return the name (employee) and department name (department) of **every employee**. An employee with no department must show NULL as the department name.`,
      hints: [`An INNER JOIN throws away employees that have no match.`, `[[LEFT JOIN]] keeps all rows of the left table (employees). If there is no match, it fills the right side with NULL.`],
      explain: `LEFT JOIN means "all rows from the left, and the right side if it exists". Check that the result has 8 rows (the number of employees). Checking the row count after a join helps you avoid mistakes.`,
    },
    z15: {
      prompt: `Return the name (department) and the number of employees (headcount) of **every department**. A department with no employees must show **0**. Sort by headcount from high to low. If equal, sort by department name in ascending order.`,
      hints: [`The departments are the base, so put departments on the left and use LEFT JOIN.`, `After the LEFT JOIN, a department with no employees stays as one row where all the employee columns are NULL.`, `[[count(*)]] counts that row as 1. Count with [[count(e.id)]] to get 0.`],
      explain: `A request to "show zero counts too" is always LEFT JOIN plus count(a column of the right table). The most common mistake is count(*), which shows an empty department as having 1 employee.`,
    },
    z16: {
      prompt: `Use the enrollment records (enrollments) to return each student name (student) and course name (course). Sort by student name, then by course name, both in ascending order.`,
      hints: [`One row in enrollments states that "one student takes one course".`, `Start from enrollments and JOIN students and courses, one each.`, `[[JOIN students s ON s.id = e.student_id JOIN courses c ON c.id = e.course_id]]`],
      explain: `Students and courses have a many-to-many (N:M) relationship, so there is a link table, enrollments, in the middle. Start from the link table and JOIN once to each side.`,
    },
    z17: {
      prompt: `Return the names of customers who have **never placed an order**.`,
      hints: [`Method 1: do a LEFT JOIN, then [[WHERE o.id IS NULL]]. This keeps only the rows with no match.`, `Method 2: [[WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id)]]`],
      explain: `Finding what is missing is called an anti-join. The two standard answers are LEFT JOIN with IS NULL, and NOT EXISTS. Avoid NOT IN. It has a trap: if the subquery contains NULL, it returns 0 rows.`,
    },
    z18: {
      prompt: `Return the names of customers who have **placed at least one order**, **without duplicates**.`,
      hints: [`A plain JOIN repeats a name once for each order. Run it first and check.`, `EXISTS only checks whether a match exists, so it does not multiply rows. You can also use [[SELECT DISTINCT]].`],
      explain: `In a 1:N relationship, joining the "1" side to the "N" side multiplies the rows N times. When you only want to know whether a match exists, EXISTS (a semi-join) states your intent most clearly.`,
    },
    z19: {
      prompt: `Return the name, the number of orders (orders), and the total order amount (total) of **every customer**. A customer with no orders must have **0** for both the count and the total. Sort by total from high to low. If equal, sort by name in ascending order.`,
      hints: [`The customers are the base, so put customers on the left and use LEFT JOIN.`, `For the count, use [[count(o.id)]]. It gives 0 when there are no orders.`, `The total becomes NULL when there are no orders: [[COALESCE(sum(o.amount), 0)]]`],
      explain: `count gives 0 when there is nothing to count. But sum gives NULL when there is nothing to add. So in a report that must include zero counts, wrap sum in COALESCE.`,
    },
    z20: {
      prompt: `Return the name (employee) and the manager's name (manager) of every employee who **earns more than their manager**.`,
      hints: [`Use the same table twice: once as the employee (e) and once as the manager (m).`, `[[JOIN employees m ON m.id = e.manager_id]]`, `[[WHERE e.salary > m.salary]]`],
      explain: `manager_id is an FK that points to the id of the same table. If you give the table two aliases, you can join it as if it were two different tables. This is a self-join.`,
    },
    z21: {
      prompt: `Return the name and salary of every employee whose **salary is higher than** the overall average salary. Sort by salary from high to low.`,
      hints: [`[[WHERE salary > avg(salary)]] is an error. You cannot use an aggregate function in WHERE.`, `Put the query that calculates the average in parentheses: [[(SELECT avg(salary) FROM employees)]]`],
      explain: `The query in parentheses runs first and produces one value (the average, 6350). The outer query uses that value like a constant. A subquery that returns one value is called a scalar subquery.`,
    },
    z22: {
      prompt: `For each department, return the department name (department), the name (name), and the salary (salary) of the employee with the **highest salary**. If there is a tie, include everyone. Exclude employees who have no department.`,
      hints: [`First think of a subquery that finds "the highest salary in my department": [[SELECT max(e2.salary) FROM employees e2 WHERE e2.dept_id = e.dept_id]]`, `In the outer query, use [[WHERE e.salary = (that subquery)]]`, `If you use GROUP BY and select max(name), the name and the salary can come from different people.`],
      explain: `The inner query refers to a value of the outer row (e.dept_id), so it is calculated again for every row. This is called a correlated subquery. It is the basic form of the "row with the maximum value in each group" problem.`,
    },
    z23: {
      prompt: `Return the **second highest salary** (second_salary) as one row. Count the same salary only once.`,
      hints: [`The highest salary is [[(SELECT max(salary) FROM employees)]].`, `The maximum among the salaries smaller than that is the second highest.`, `Another way: [[SELECT DISTINCT salary ... ORDER BY salary DESC LIMIT 1 OFFSET 1]]`],
      explain: `Split the problem into two steps. 1) Find the largest value. 2) Find the largest value that is smaller than it. Even a hard-looking problem becomes a subquery when you ask "what do I need to find first?"`,
    },
    z24: {
      prompt: `Assign a grade (grade) to each student: **A** for 90 or above, **B** for 70 or above, **C** for anything else, and **미제출** if there is no score.`,
      hints: [`[[CASE WHEN condition THEN value WHEN condition THEN value ELSE value END]]`, `CASE checks the lines from the top, one by one. It stops at the first line that matches.`, `NULL is never true in any comparison, so it falls to ELSE. Put the NULL check at the top.`],
      explain: `CASE checks the conditions in order. So if you write the 90 line first, the 70 line only receives scores from 70 to 89. If you do not handle NULL first, a missing score becomes C.`,
    },
    z25: {
      prompt: `For each class, return the number of students who **passed** (60 or above) as passed, and the number who **failed** (below 60) as failed. Do not count students who did not submit in either column. Sort by class name in ascending order.`,
      hints: [`In one GROUP BY, calculate two aggregates with different conditions side by side.`, `[[count(*) FILTER (WHERE score >= 60)]]`, `Another way: [[sum(CASE WHEN score >= 60 THEN 1 ELSE 0 END)]]`],
      explain: `Spreading counts for different conditions "sideways" is called conditional aggregation. FILTER is the clean PostgreSQL syntax. sum(CASE ...) works in any database. It is good if you can explain both.`,
    },
    z26: {
      prompt: `Return the **submission rate** (submit_rate) of each class as a percentage: number of submitters ÷ number of students × 100, rounded to one decimal place. Sort by class name in ascending order.`,
      hints: [`The number of submitters is [[count(score)]]. The number of students is [[count(*)]].`, `Integer divided by integer drops the decimal part. Multiply by [[100.0]] first to get a decimal number.`, `[[round(value, 1)]]`],
      explain: `In PostgreSQL, 2 / 3 is 0. This is the most common bug when you calculate a ratio. Get into the habit of multiplying the numerator by a decimal such as 100.0 first.`,
    },
    z27: {
      prompt: `Return the emails that signed up **two or more times**, with the number of signups (times). Sort by times from high to low.`,
      hints: [`Group by email and count the rows.`, `[[HAVING count(*) > 1]]`],
      explain: `"Find duplicates" always has the same shape: GROUP BY the columns that define a duplicate, then HAVING count(*) > 1. It is the first query in a data quality check.`,
    },
    z28: {
      prompt: `For each email, return the id and the email of the **earliest signup record** (the row with the smallest id). Sort by id in ascending order.`,
      hints: [`Group by email and pick the smallest id in each group: [[min(id)]]`, `In PostgreSQL, [[SELECT DISTINCT ON (email) ... ORDER BY email, id]] also works.`],
      explain: `"Removing" duplicates means choosing one representative row for each group. You must first decide which row to keep (the earliest? the latest?). Then you can write the query.`,
    },
    z29: {
      prompt: `Combine the online customers and the store customers. Return **all customer names** **without duplicates**.`,
      hints: [`Stack the results of two SELECT statements on top of each other.`, `[[UNION]] removes duplicates. [[UNION ALL]] keeps them.`],
      explain: `A JOIN attaches tables side by side. UNION stacks them vertically. UNION is slower because it needs a sort or a hash to remove duplicates. When you know there are no duplicates, use UNION ALL.`,
    },
    z30: {
      prompt: `Return the names of online customers who have **never bought in a store**.`,
      hints: [`Subtract the rows of the second result from the first result.`, `[[EXCEPT]]`],
      explain: `EXCEPT is set difference. INTERSECT is set intersection. You use them to compare two query results and find the rows that exist only in one of them. Order matters: A EXCEPT B is different from B EXCEPT A.`,
    },
    z31: {
      prompt: `Return the id, order date, and amount of orders placed in **April 2025**. Sort by order date in ascending order.`,
      hints: [`Use "on or after the start date, before the first day of the next month": [[order_date >= '2025-04-01' AND order_date < '2025-05-01']]`, `This "half-open interval" habit is also safe for timestamp columns.`],
      explain: `Write a date range as "start inclusive, end exclusive". You do not need to know how many days the month has. You also avoid the bug where a timestamp column misses the daytime of the last day.`,
    },
    z32: {
      prompt: `Return the number of orders (orders) and the total amount (total) per month. The month (month) must be a string like **'2025-03'**. Sort by month in ascending order.`,
      hints: [`[[to_char(order_date, 'YYYY-MM')]] turns a date into text like '2025-03'.`, `[[GROUP BY 1]] means "group by the first column of SELECT".`],
      explain: `Reducing a date to its month and then grouping by that value is the basis of time-series aggregation. In real work, people also use date_trunc('month', ...) a lot.`,
    },
    z33: {
      prompt: `Assign a **rank** (rnk) by score from high to low. Tied scores get the same rank, and the next rank is skipped (1, 2, 2, 2, 5 ...). Sort by rank, then by student name in ascending order.`,
      hints: [`[[rank() OVER (ORDER BY score DESC)]]`, `Unlike GROUP BY, a window function does not reduce rows. It only adds one calculated value next to each row.`],
      explain: `The ORDER BY inside OVER decides "in which order to rank". The ORDER BY at the end decides "in which order to show the result". They are different things. rank skips numbers after a tie, dense_rank does not skip, and row_number gives different numbers even to ties.`,
    },
    z34: {
      prompt: `For each class, return the class, the name, and the score of the student with the **highest score**. If there is a tie, include everyone. Sort by class, then by name in ascending order.`,
      hints: [`[[PARTITION BY class]] ranks each class separately.`, `You cannot use a window function result in the WHERE of the same SELECT.`, `Wrap it in a subquery, then use [[WHERE rnk = 1]] in the outer query.`],
      explain: `"Top N per group" is the most common pattern in analytics queries. 1) Rank the rows in each group with PARTITION BY. 2) Filter by rank in the outer query. It solves the same problem as "top earner in each department" with a different tool.`,
    },
    z35: {
      prompt: `Return the number of visitors per day and the **change from the previous day** (diff = today − previous day). The first day has no previous day, so it is NULL. Sort by date in ascending order.`,
      hints: [`[[lag(visitors) OVER (ORDER BY day)]] is the visitors value of the row just before.`, `[[visitors - lag(visitors) OVER (ORDER BY day)]]`],
      explain: `lag takes the value from the previous row. lead takes it from the next row. In the past, you had to self-join the table with a one-day shift. Now it takes one line. "Day over day" and "month over month" all have this shape.`,
    },
    z36: {
      prompt: `Return the number of visitors per day and the **running total** (running_total) from the first day. Sort by date in ascending order.`,
      hints: [`[[sum(visitors) OVER (ORDER BY day)]]`, `When OVER has an ORDER BY, the sum covers only "from the start to the current row".`],
      explain: `If you add OVER (ORDER BY ...) to sum, you get a running total instead of the grand total. This is the moment an aggregate function becomes a window function.`,
    },
  },
};
