export default {
  track: { id: 't4', title: `DBA: Transactions & Operations`, blurb: `Transactions, isolation levels, MVCC, locks, WAL, backup and replication, privileges, and monitoring. This is the knowledge you need to run a database so that it stays correct and stays alive.`, goal: `Graduation criteria: (1) Draw the two-session timelines for a lost update and a deadlock on paper, and explain the fixes. (2) Draw how xmin / xmax / ctid change after one UPDATE, and explain in English, in two minutes, why VACUUM is needed. (3) When someone says "the database is slow", write down the six views you would check, in order, without notes. (4) Create a read-only role with GRANT, and restore a pg_dump backup in a real terminal.` },
  lessons: {
    'd01-transactions-acid': {
      read: `
### A transaction is a group of operations that is all or nothing
A bank transfer is two UPDATE statements. If the server crashes after the withdrawal but before the deposit, the money disappears. A **transaction** groups several statements into one logical unit of work. Either all of them take effect ([[COMMIT]]) or none of them do ([[ROLLBACK]]).

~~~sql
BEGIN;
UPDATE accounts SET balance = balance - 300 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 300 WHERE account_id = 2;
COMMIT;   -- both become permanent here. If it fails before this, neither happened.
~~~

### ACID, one letter at a time
| Letter | One-line definition | What goes wrong if it breaks | What protects it |
|---|---|---|---|
| **A**tomicity | All or nothing | The withdrawal happens but the deposit does not | Rollback, WAL |
| **C**onsistency | Committed data never breaks the rules | An account with a negative balance remains | Constraints (CHECK, FK, UNIQUE) + the application |
| **I**solation | Concurrent transactions do not see each other's intermediate state | Another session reads a balance total in the middle of a transfer | MVCC, locks |
| **D**urability | Committed data is not lost | A power failure right after a commit erases an order | WAL + fsync |

### What you must know about PostgreSQL
- A statement run without BEGIN is **autocommitted**. One statement is one transaction.
- If an error happens inside a transaction, the transaction becomes **aborted**. The server rejects every later statement and accepts only ROLLBACK.
- [[SAVEPOINT]] marks an intermediate save point inside a transaction. [[ROLLBACK TO SAVEPOINT]] undoes work back to that point only, and you can keep going.
- In PostgreSQL, **DDL is transactional too**. CREATE TABLE and ALTER TABLE can be rolled back. This lets you deploy a schema change as all or nothing. (In MySQL and Oracle, DDL commits implicitly.)

> A classic production incident: a session that ran BEGIN and forgot COMMIT (idle in transaction). It holds locks and even blocks VACUUM. Keep transactions **short**.
`,
      steps: [
        { say: `Wrap the transfer in a transaction, but end it with ROLLBACK instead of COMMIT. Compare the SELECT inside the transaction with the SELECT after the ROLLBACK.` },
        { say: `Consistency (C): Dave's balance is 250, and you try to withdraw 400. The CHECK (balance >= 0) constraint blocks it. Notice that the deposit to Carol runs first, and then the withdrawal fails.`, note: `The error message is: violates check constraint "accounts_balance_check". The transaction is still open, but it is in the aborted state.` },
        { say: `In an aborted transaction, even a SELECT is rejected. Run it and read the error message.`, note: `"current transaction is aborted, commands ignored until end of transaction block". When you see this message in a log, look for the real error before it.` },
        { say: `Leave with ROLLBACK. Check that the earlier, successful deposit to Carol was also undone. This is atomicity (A).` },
        { say: `SAVEPOINT: make a savepoint after the withdrawal, then run a statement that fails on purpose.` },
        { say: `Roll back only to the savepoint, not the whole transaction. Then continue with the correct statement and commit. The withdrawal (-100) is still in effect.` },
        { say: `DDL is transactional too. Create a table and insert a row, then ROLLBACK. The table itself disappears as if it never existed.`, note: `NULL means the table does not exist.` },
      ],
      problems: {
        'd01-p1': {
          prompt: `**Transfer 250** from Alice (account 1) to Carol (account 3). The grader checks the full state of the accounts table after your statement runs. Challenge: write the withdrawal and the deposit in **one statement**.`,
          hints: [`Two UPDATE statements are enough to pass. This grading environment runs your code inside a transaction automatically and rolls it back at the end.`, `For one statement, use a data-modifying CTE, like WITH debit AS (UPDATE … RETURNING account_id) UPDATE …`, `A single statement is atomic by itself. It never runs only halfway.`],
          explain: `The basic form is two UPDATE statements wrapped in BEGIN … COMMIT. If you put them in one statement with a data-modifying CTE, the application has no chance to forget the COMMIT.`,
        },
        'd01-p2': {
          prompt: `**Transfer 400** from Bob (account 2) to Dave (account 4) and record it in transfer_log. Condition: **all three actions** (withdrawal, deposit and log record) must happen only if the source account has enough balance. Prepared table: transfer_log(log_id auto-increment, from_id, to_id, amount).`,
          hints: [`Add AND balance >= 400 to the withdrawal UPDATE, and pass its success to the next step with RETURNING.`, `For the deposit, use WHERE … AND EXISTS (SELECT 1 FROM debit). For the log, use INSERT … SELECT … WHERE EXISTS (SELECT 1 FROM credit).`, `The shape is WITH debit AS (UPDATE …), credit AS (UPDATE …) INSERT INTO transfer_log …`,],
          explain: `If you put the balance check and the deduction in the WHERE of one UPDATE, there is no gap where another session withdraws first after you checked. If the balance is too low, debit returns 0 rows, so neither the deposit nor the log record happens.`,
        },
        'd01-p3': {
          prompt: `Add a **currency** column (text, NOT NULL, default 'KRW') to accounts, and change only Alice's (account 1) currency to 'USD'. In PostgreSQL, this schema change and the data fix run together in one transaction.`,
          hints: [`ALTER TABLE accounts ADD COLUMN currency text NOT NULL DEFAULT 'KRW';`, `Then use an UPDATE to change only row 1.`],
          explain: `Because DDL is transactional, if the UPDATE fails in the middle of a migration, the added column is rolled back too. A big advantage of deploying on PostgreSQL is that no half-applied schema is left behind.`,
        },
      },
      paper: { task: `1. Cover the table. Write the English word for each ACID letter, a one-line definition, and "what goes wrong if it breaks", using a bank transfer as the example.
2. Draw a timeline: BEGIN → withdrawal UPDATE → (server down) → restart. What is the balance after the restart? Explain why in one sentence.
3. Write by hand the result of the last SELECT when you run the code below. Then run "Check my hand-solved answer".

~~~sql
BEGIN;
INSERT INTO sp_trace VALUES (1);
SAVEPOINT a;
INSERT INTO sp_trace VALUES (2);
SAVEPOINT b;
INSERT INTO sp_trace VALUES (3);
ROLLBACK TO SAVEPOINT a;
INSERT INTO sp_trace VALUES (4);
COMMIT;
SELECT * FROM sp_trace ORDER BY v;
~~~` },
    },
    'd02-isolation-levels': {
      read: `
### The problem: concurrent transactions can corrupt each other
To get perfect isolation, you could line up the transactions and run them one at a time (serial execution). But that is slow. So a database lets you choose how much interference to allow, using an **isolation level**. The lower the level, the faster it runs, and the more anomalies can happen.

### Five anomalies
| Anomaly | What happens |
|---|---|
| Dirty read | You read a value that another transaction has **not yet committed** |
| Non-repeatable read | You read the same row twice, and in between someone committed, so **the value has changed** |
| Phantom read | You run the same query twice, and **rows have appeared or disappeared** |
| Lost update | Two sessions read the same value, each computes and writes, and **one update is overwritten** |
| Write skew | Two sessions **read the same data and change different rows**. Each follows the rule, but together they break it |

### Lost update as a timeline
~~~
initial stock = 10
time   Session A                       Session B
t1     SELECT stock          → 10
t2                                     SELECT stock          → 10
t3     UPDATE SET stock = 9  (10 - 1)
t4                                     UPDATE SET stock = 9  (10 - 1)
result: two were sold, but stock is 9. A's update was lost.
~~~
There are three fixes. (1) Do the read, the calculation and the write in **one statement** ([[SET stock = stock - 1]]). (2) Lock the row first with [[SELECT … FOR UPDATE]]. (3) Use a higher isolation level and retry on failure.

### PostgreSQL isolation levels
| Level | Dirty read | Non-repeatable | Phantom | Write skew | How it works |
|---|---|---|---|---|---|
| READ UNCOMMITTED | Not possible | Possible | Possible | Possible | Behaves exactly like READ COMMITTED |
| **READ COMMITTED** (default) | Not possible | Possible | Possible | Possible | A new snapshot **for each statement** |
| REPEATABLE READ | Not possible | Not possible | Not possible | **Possible** | **One snapshot for the whole transaction** (snapshot isolation) |
| SERIALIZABLE | Not possible | Not possible | Not possible | Not possible | SSI: detects dangerous read-write dependencies and fails one side |

- Thanks to MVCC, PostgreSQL has **no dirty reads at any level.**
- The SQL standard allows phantoms at REPEATABLE READ, but PostgreSQL does not produce them.
- Lost update: at READ COMMITTED it can happen, as in the timeline above. At REPEATABLE READ and above, the session that writes later fails with an error.
- REPEATABLE READ and SERIALIZABLE raise an **error (SQLSTATE 40001, serialization_failure)** when transactions conflict. **The application must retry the whole transaction from the start.** If you have no retry code, you are not ready to use these levels.

> A classic interview question: "What is PostgreSQL's default isolation level? What is the difference between REPEATABLE READ and SERIALIZABLE?" The answer: READ COMMITTED. The difference is whether write skew is prevented.
`,
      steps: [
        { say: `Check the default isolation level, then change the level for one transaction. PostgreSQL accepts the READ UNCOMMITTED syntax, but it behaves like READ COMMITTED.` },
        { say: `You must set the isolation level **before the first query** of a transaction. After the snapshot is taken, you cannot change it. Try changing it too late, on purpose.` },
        { say: `Clean up with ROLLBACK and do it again in the correct order.` },
        { say: `From here you need two sessions, so use a **terminal**. Start a throwaway PostgreSQL container (first line). Wait about 5 seconds. Then connect with psql (second line) from **two terminal windows (A and B)**.`, note: `Docker Desktop must be running. If psql refuses the connection, try again after a few seconds. If you see (END) at the bottom of a result, the result was long and a pager opened. Press q to return to the prompt.` },
        { say: `[Experiment 1: snapshot] Create a practice table. Then A reads the balance in a REPEATABLE READ transaction. A's snapshot is fixed at this first query.` },
        { say: `B changes the same row and commits (there is no BEGIN, so it autocommits).` },
        { say: `A still sees 100 from its own snapshot. If A then tries to write based on that stale value, PostgreSQL blocks it. This is the moment a lost update turns into an error.`, note: `At READ COMMITTED (just BEGIN;), the second SELECT would see 50 (a non-repeatable read), and the UPDATE would succeed with 60. To see it yourself, reset the value with UPDATE acct SET balance = 100 WHERE id = 1;. Then change the first line to just BEGIN; and repeat the order A, B, A once more.` },
        { say: `[Experiment 2: write skew] The rule is that at least one doctor must always be on call. A thinks "there are two doctors, so I can leave" and updates its own row. It does not commit yet.` },
        { say: `B makes the same decision. A has not committed yet, so B's snapshot also shows two doctors. They change **different rows**, so there is no lock conflict either.` },
        { say: `A commits too. Both succeeded, and now no doctor is on call. This is write skew.` },
        { say: `[Experiment 3: SERIALIZABLE] Reset the data and repeat the same steps with SERIALIZABLE. Start with A.` },
        { say: `B also does the same thing with SERIALIZABLE and commits.` },
        { say: `This time one of the two transactions fails. In this order, it is usually A, which commits later.`, note: `The error can occur at B's UPDATE or at COMMIT. Either way, exactly one side fails, and the SQLSTATE is 40001. If the failed side retries, it now sees only one doctor on call, and it makes the correct decision.` },
        { say: `When you finish, exit both psql sessions (\\q) and remove the container.`, note: `-v also removes the data volume (about 40 MB) that the container used. If you leave it out, each practice run leaves one orphaned volume behind.` },
      ],
      problems: {
        'd02-p1': {
          prompt: `Apply the order requests (order_requests) to the inventory (inventory). Deduct stock **only for products with enough stock**, and leave requests that cannot be filled untouched. You must do "read, calculate, write" in one UPDATE statement so that no lost update happens. Prepared tables: inventory(product_id, stock with CHECK stock >= 0), order_requests(req_id, product_id, qty).`,
          hints: [`UPDATE inventory i SET … FROM order_requests r WHERE r.product_id = i.product_id`, `Put the stock check in the WHERE of the same statement: AND i.stock >= r.qty`, `Calculate relative to the current value, like SET stock = i.stock - r.qty.`],
          explain: `At READ COMMITTED, if the target row is locked, an UPDATE waits. When the lock is released, it **re-evaluates the WHERE on the latest version**. So it is safe when the check and the deduction are in one statement. If you read with SELECT, calculate in the application, and then UPDATE, a lost update can happen in the gap.`,
        },
        'd02-p2': {
          prompt: `**Optimistic locking.** An editor read document 1 when it was at version 3, and document 2 when it was at version 6. Write one UPDATE for each document that saves body = 'final'. The save must succeed **only if the version you read equals the current version**, and a successful save must increase version by 1. (Document 2 was changed by someone else in the meantime, so its current version is 7.) Prepared table: docs(doc_id, body, version).`,
          hints: [`WHERE doc_id = 1 AND version = 3`, `SET body = 'final', version = version + 1`, `The UPDATE for document 2 should affect 0 rows. The application sees "affected rows = 0" and reports a conflict.`],
          explain: `This prevents lost updates without holding locks for a long time. It is the standard pattern in web applications, where conflicts are rare and users keep a screen open for a long time. Document 2 must not be saved and must stay as it was.`,
        },
      },
      paper: { task: `1. Draw the lost update timeline yourself. Put time (t1 to t4) on the vertical axis and two columns, session A and session B. Both sessions sell one item from a stock of 10.
2. On that drawing, mark in different colors **at which point and what** each of the three fixes changes (one-statement UPDATE / SELECT … FOR UPDATE / REPEATABLE READ + retry).
3. Fill in the table (Possible / Not possible). When you finish, run "Check my hand-solved answer" to compare.

| PostgreSQL level | Dirty read | Non-repeatable read | Phantom read | Write skew |
|---|---|---|---|---|
| READ UNCOMMITTED | | | | |
| READ COMMITTED | | | | |
| REPEATABLE READ | | | | |
| SERIALIZABLE | | | | |

4. Draw write skew as a two-session timeline using the on-call doctor example. Then write one sentence on why row locks cannot prevent it.` },
    },
    'd03-mvcc-vacuum': {
      read: `
### The core idea: create a new version instead of overwriting
PostgreSQL does not change a row in place. **UPDATE = mark the old version as expired + insert a new version.** A reader can keep seeing the old version that matches its snapshot, so **readers and writers do not block each other.** This is MVCC (multi-version concurrency control).

Every row version (tuple) has hidden system columns.
| Column | Meaning |
|---|---|
| [[xmin]] | The id of the transaction that **created** this version |
| [[xmax]] | The id of the transaction that **deleted or expired** (or locked) this version. 0 means it is still valid |
| [[ctid]] | The physical location (page number, slot number inside the page) |

~~~
UPDATE accounts SET balance = 900 WHERE account_id = 1;   -- run by transaction 746

before    (0,1)  xmin=745  xmax=0     balance=1000   ← live version
after     (0,1)  xmin=745  xmax=746   balance=1000   ← expired version; points to the new version (0,5)
          (0,5)  xmin=746  xmax=0     balance=900    ← new version
~~~

### Who sees which version (visibility rules)
For a version to be visible to a snapshot, both of these must be true.
1. The **creating transaction (xmin)** has committed, and it finished before the snapshot was taken.
2. There is no **expiring transaction (xmax)**, or it has not committed, or it finished after the snapshot.

The xmin / xmax left by a rolled-back transaction is treated as if it never happened. That is why a PostgreSQL ROLLBACK erases nothing and finishes immediately.

### The cost: dead versions pile up
- An old version that nobody can see any more is a **dead tuple**. When they pile up, tables and indexes **bloat**, and reading the same data touches more pages.
- **VACUUM** makes the space of dead tuples **reusable**. It usually does not shrink the file. To shrink it, you need [[VACUUM FULL]], which rewrites the whole table and takes an exclusive lock on it.
- In production, **autovacuum** runs automatically. Do not turn it off.
- VACUUM cannot remove a version that **the oldest open transaction might still see**. One long-running transaction can cause bloat across the whole database.

### Two more things to know
- **HOT update**: if no indexed column changes and the page has free space, PostgreSQL creates the new version without touching the indexes. This is why you lower [[fillfactor]] on tables that are updated often.
- **Transaction ID wraparound**: the xid is 32 bits, so it wraps around after about 4 billion transactions. VACUUM prevents trouble by **freezing** old rows. If autovacuum cannot run for a long time, the database can end up refusing writes.

> In the terms of CMU 15-445 L20, PostgreSQL uses append-only version storage, an oldest-to-newest version chain, and background vacuum.
`,
      steps: [
        { say: `Create a small table and query the hidden columns along with the data. Think about why both rows have the same xmin (one INSERT statement = one transaction).` },
        { say: `UPDATE the row with id = 1. Before you run it, predict what happens to ctid and xmin.`, note: `The ctid of id = 1 changed from (0,1) to (0,3). The row was not changed in place. A new version went into the third slot of the page.` },
        { say: `A SELECT does not show the old version. Use the pageinspect extension to look inside the page directly. Look at t_xmax and t_ctid in slot 1.`, note: `Slot 1: the expired old version (t_xmax is set, and t_ctid points to the new version (0,3)). Slot 3: the new version. The old version stays in the page until VACUUM.` },
        { say: `The secret of rollback: if you DELETE and then ROLLBACK, the row is visible again, but the rolled-back transaction's id **stays** in xmax. This is fine, because the visibility rules ignore an xmax that did not commit.` },
        { say: `Create bloat: UPDATE every row of a 20,000-row table. Watch how the dead tuple count and the table size change.` },
        { say: `Run VACUUM. In the VERBOSE output, find "tuples: 20000 removed". The dead tuples go to 0, but the file size stays the same.` },
        { say: `Run the full UPDATE again. The size does not grow, because VACUUM left free space that can be reused. The last query shows the "xid age", which you use to watch for wraparound.`, note: `In production, you monitor whether age(relfrozenxid) is getting close to autovacuum_freeze_max_age (default 200 million).` },
      ],
      problems: {
        'd03-p1': {
          prompt: `The following just happened to table t_ver: INSERT 3 rows, then UPDATE id 1 twice, then DELETE id 3. Using pageinspect, count the **tuple versions that actually sit on page 0**. live_versions is the number of versions that are still valid (t_xmax = 0). expired_versions is the number of expired versions (t_xmax is not 0). **Predict both numbers before you run it.**`,
          hints: [`FROM heap_page_items(get_raw_page('t_ver', 0))`, `count(*) FILTER (WHERE t_xmax = '0')`, `SELECT * FROM t_ver shows only 2 rows, but the page holds more versions than that.`],
          explain: `You can see 2 rows (the latest version of id 1, and id 2), but the page holds 5 versions. That is 3 from the INSERT plus 2 new versions from the UPDATEs. Of these, the two old versions of id 1 and the deleted id 3 are expired. A DELETE does not remove the row either. It only stamps xmax.`,
        },
        'd03-p2': {
          prompt: `**Implement the visibility rules in SQL.** tuple_versions holds the row versions. xact_status holds the status of each transaction (committed / aborted / in_progress). Find the versions that are visible to a transaction with **snapshot xid = 105**. The rules: (1) The creating transaction (created_by) is committed and is less than 105. (2) The expiring transaction (deleted_by) is 0 (none), or is not committed, or is 105 or greater. Order the output by row_id.`,
          hints: [`Join xact_status twice: use JOIN for the creating side and LEFT JOIN for the expiring side (if deleted_by = 0, there is no match).`, `It is easier to flip condition (2): if a transaction that is committed and less than 105 expired the version, it is not visible.`, `AND NOT (v.deleted_by <> 0 AND d.status = 'committed' AND v.deleted_by < 105)`],
          explain: `Row 1 has three versions, but only b is visible to snapshot 105. Version a was expired by 102, and version c was created by 107, which is in the future. For row 2, transaction 103 tried to delete it but rolled back, so x is still visible. For row 3, the creating transaction is still in progress, so it is not visible. The key point of MVCC is that at most one version of each row is visible.`,
        },
      },
      paper: { task: `1. Draw an empty page and apply the following in order. For each version, write (slot number, xmin, xmax, value).
   - Transaction 100: INSERT (id = 1, val = 'a')
   - Transaction 105: UPDATE val = 'b'
   - Transaction 110: UPDATE val = 'c'
2. What value does each of three transactions with snapshots 103, 107 and 112 see? (Assume 100, 105 and 110 have all committed.)
3. If the snapshot of the oldest open transaction is 107, which of the three versions can VACUUM remove, and which can it not remove? Give the reason in one sentence.
4. In one sentence: why does a ROLLBACK in PostgreSQL finish immediately?` },
    },
    'd04-locks-deadlocks': {
      read: `
### You still need locks, even with MVCC
Thanks to MVCC, **readers do not block writers, and writers do not block readers.** But **two transactions cannot write the same row at the same time.** The transaction that writes first holds a row lock. The later one waits until the first transaction ends. Locks are released **when the transaction ends** (COMMIT / ROLLBACK).

### Two layers of locks
| Layer | Who takes it | Example |
|---|---|---|
| Table lock (8 modes) | Every statement, automatically | SELECT takes ACCESS SHARE, UPDATE takes ROW EXCLUSIVE, ALTER TABLE takes ACCESS EXCLUSIVE |
| Row lock | UPDATE / DELETE / SELECT … FOR UPDATE | Blocks only other writes to the same row |

- Weak table locks do not conflict with each other. A SELECT and an UPDATE run at the same time on the same table.
- [[ACCESS EXCLUSIVE]] **conflicts with everything, including SELECT**. Most ALTER TABLE commands, DROP, TRUNCATE and VACUUM FULL take this lock.
- Row locks are not recorded row by row in [[pg_locks]]. The row's [[xmax]] records who locked it. In pg_locks you see table locks and the locks that waiting sessions have requested.

### The lock queue: how one ALTER TABLE stops a service
~~~
Session A: BEGIN; SELECT * FROM orders;       -- holds ACCESS SHARE (the transaction is never closed)
Session B: ALTER TABLE orders ADD COLUMN …;   -- needs ACCESS EXCLUSIVE → waits for A
Session C: SELECT * FROM orders;              -- queues behind B → even a plain SELECT stops
Sessions D, E, F …                            -- all wait; the connections run out
~~~
Lock requests are served in **queue order**. The SELECT statements that queue behind the waiting ALTER do not conflict with A, but they still stop. So always put [[SET lock_timeout = '2s']] before a production DDL statement, and retry a little later if it fails.

### Deadlock
~~~
Session A: UPDATE … WHERE id = 1;              Session B: UPDATE … WHERE id = 2;
Session A: UPDATE … WHERE id = 2;  (B waits)   Session B: UPDATE … WHERE id = 1;  (A waits)
→ a cycle of sessions waiting for each other. It never ends by itself.
~~~
PostgreSQL waits for [[deadlock_timeout]] (default 1 second). Then it looks for a cycle in the wait relationships and **aborts one transaction with an error**. There is one way to prevent deadlocks: **all code locks in the same order** (for example, always in ascending id).

### Practical tools
- [[SELECT … FOR UPDATE]]: lock the rows you read until you have changed them (prevents lost updates).
- [[FOR UPDATE SKIP LOCKED]]: skip rows that are already locked. This is the standard pattern for several workers to take different jobs from a job queue.
- [[FOR UPDATE NOWAIT]]: do not wait, and raise an error immediately.
- [[pg_blocking_pids(pid)]]: shows who is blocking me.
`,
      steps: [
        { say: `Lock one row with FOR UPDATE, then look at the locks this session holds in pg_locks. In the last SELECT, check that the xmax of row 1 is not 0. A row lock is recorded in the row itself.`, note: `You see RowShareLock on accounts (the ROW SHARE mode, at the table layer). The locked row itself does not appear as one line in pg_locks.` },
        { say: `Each statement takes a different table lock. UPDATE takes ROW EXCLUSIVE, and ALTER TABLE takes ACCESS EXCLUSIVE. Undo both with ROLLBACK.`, note: `While a transaction that holds ACCESS EXCLUSIVE is open, even a SELECT from another session cannot read this table.` },
        { say: `To reproduce waiting and deadlocks, you need two sessions. Start the container in a **terminal** (first line). After about 5 seconds, connect from two terminal windows (A and B) with the second line.`, note: `Docker Desktop must be running. If you see (END) at the bottom of a result, the result was long and a pager opened. Press q to return to the prompt.` },
        { say: `[Deadlock experiment] A locks row 1.` },
        { say: `B locks row 2. They are different rows, so there is no conflict yet.` },
        { say: `A tries to change row 2. B holds it, so A **hangs** (the prompt does not come back). Leave it as it is and go to B.` },
        { say: `In B, first query "who is blocked by whom" (A is blocked by B). Then B tries to change row 1, and the cycle is complete.`, note: `After about 1 second (deadlock_timeout), one side (usually B) gets "ERROR: deadlock detected", and the UPDATE of the other side is released. The DETAIL lines show which process waited for which.` },
        { say: `[Lock queue experiment] A cleans up, then runs a plain SELECT and **does not close** the transaction.` },
        { say: `B cleans up, sets lock_timeout, and tries ALTER TABLE. It waits because of A's ACCESS SHARE lock, and gives up by itself after 2 seconds. Without lock_timeout, B would have held up every later query until A finished.` },
        { say: `When A closes its transaction, the lock is released. After that, running the same ALTER TABLE in B succeeds immediately.` },
        { say: `Exit both psql sessions (\\q) and remove the container.`, note: `-v also removes the data volume (about 40 MB) that the container used. If you leave it out, each practice run leaves one orphaned volume behind.` },
      ],
      problems: {
        'd04-p1': {
          prompt: `Before you start a transfer, lock **only wallets 3 and 1**. To avoid deadlocks, always lock in **ascending account_id order**. The grader checks which rows are locked (xmax). Prepared table: wallet(account_id, owner, balance).`,
          hints: [`SELECT … FROM wallet WHERE account_id IN (1, 3)`, `Put FOR UPDATE after ORDER BY account_id.`, `Lock only the rows you need. If you lock the whole table, every other transfer waits.`],
          explain: `If all transfer code locks "from the smaller id first", a cycle cannot form in the wait relationships. A deadlock happens when code that locks 1 then 3 (A) is mixed with code that locks 3 then 1 (B).`,
        },
        'd04-p2': {
          prompt: `**A job queue worker.** Write **one statement** that takes the **2 oldest** jobs with status 'queued' (by created_at, then job_id for ties) and changes them to 'running'. It must skip jobs that another worker has already locked, without waiting. Prepared table: jobs(job_id, status, created_at).`,
          hints: [`Inner part: SELECT job_id FROM jobs WHERE status = 'queued' ORDER BY created_at, job_id LIMIT 2 FOR UPDATE SKIP LOCKED`, `Outer part: UPDATE jobs SET status = 'running' WHERE job_id IN (…) RETURNING job_id`, `Order by created_at, not by job_id. Job 6 is the oldest.`],
          explain: `Without SKIP LOCKED, the workers queue up in front of the same "oldest job" and work one at a time. SKIP LOCKED skips locked rows, so each worker takes different jobs. This is the standard way to build a job queue with only PostgreSQL, without a separate message queue.`,
        },
        'd04-p3': {
          prompt: `You are handling an incident. Query the **locks the current session holds on tables**. Include only ordinary tables in the public schema (pg_class.relkind = 'r'). Return the table name and the lock mode, ordered by name and then mode. (The grading environment has already taken different locks on three tables.)`,
          hints: [`pg_locks l JOIN pg_class c ON c.oid = l.relation JOIN pg_namespace n ON n.oid = c.relnamespace`, `WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation'`, `To exclude indexes (relkind = 'i') and system catalogs, use n.nspname = 'public' AND c.relkind = 'r'`],
          explain: `UPDATE takes ROW EXCLUSIVE. LOCK TABLE … IN SHARE MODE takes SHARE. ALTER TABLE takes ACCESS EXCLUSIVE. In a real incident, you drop the pid condition and first look for the rows with granted = false (the waiting sessions).`,
        },
      },
      paper: { task: `1. Draw a deadlock. Draw a timeline (4 steps) for sessions A and B, and next to it draw the wait-for graph (arrows A → B and B → A). An arrow means "waits for".
2. Redraw the same work, but with both sessions "locking in ascending id order". Explain in one sentence why no cycle forms.
3. Write the lock queue scenario from memory: a SELECT transaction left open, then ALTER TABLE, then the SELECT statements that follow. Include the lock mode name that each session wants.
4. Fill in the table. Write O if the two can run at the same time on the same table. Write X if one side waits.

| | SELECT | UPDATE (different row) | UPDATE (same row) | ALTER TABLE |
|---|---|---|---|---|
| SELECT | | | | |
| UPDATE | | | | |` },
    },
    // @@END
  },
};
