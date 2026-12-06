export default {
  lessons: {
    'd05-wal-recovery': {
      read: `
### The problem: memory is fast, but it is lost when the power goes out
Writing the changed page to the data file on disk after every row update (a random write) is too slow. So a change happens first only in the **buffer pool (shared buffers)** in memory. The changed pages (dirty pages) go down to disk later. But what if the server dies before that?

### The solution: Write-Ahead Logging
**Rule 1: Before a data page is written to disk, the log (WAL) that records its change must be written to disk first.**
**Rule 2: COMMIT returns success only after the WAL of that transaction is safely written (flushed) to disk.**

~~~
UPDATE runs
  1. Modify the page in the buffer pool (memory)        → dirty page
  2. Record the change in the WAL buffer (memory)
COMMIT
  3. Flush + fsync the WAL to disk           ← "commit done" only after this finishes
  … later …
  4. A checkpoint or the background writer writes the dirty page to the data file
~~~
WAL is a **sequential write** that appends to the end of a file, so it is fast. The slow random writes are put off until later.

### Crash recovery
When it restarts, PostgreSQL **replays the WAL (redo) from the redo point of the last checkpoint**. Changes that never reached the disk come back.
- Committed transaction: its commit record is in the WAL, so it is recovered → **Durability**
- Uncommitted transaction: its changes are redone, but there is no commit record, so MVCC treats those versions as **invisible** → **Atomicity**

> The textbook algorithm ARIES (CMU L22) has three phases: analysis, redo, undo. PostgreSQL has **no undo phase.** Old versions stay in the table, so there is nothing to roll back. The price for this is VACUUM.

### Terms
| Term | Meaning |
|---|---|
| LSN (log sequence number) | A position inside the WAL. An address that only grows. Example: 0/3F9D6A8 |
| checkpoint | Writes all dirty pages at that moment to disk and leaves a mark: "recovery can start redo from here" |
| full page write | The first time a page is changed after a checkpoint, the whole page is written to the WAL (protection against half-written pages) |
| fsync | A call that forces data to the storage device, not just the OS cache. **If you turn it off, durability is gone** |
| synchronous_commit | When off, the commit returns without waiting for the flush. It is faster, but a crash can lose the last few commits (the data is not corrupted) |

Frequent checkpoints raise the I/O load. Rare checkpoints leave more WAL to replay, so recovery takes longer. [[checkpoint_timeout]] and [[max_wal_size]] set this balance.

WAL is not only for recovery. **Replication** and **point-in-time recovery (PITR)** also replay the same WAL somewhere else (next lesson).
`,
      steps: [
        { say: `Look at the current WAL position (LSN). If nothing is written, it stays the same when you run it again.` },
        { say: `INSERT 10,000 rows and measure how much WAL it creates. Write down the start LSN in a table, then compute the difference after the INSERT finishes.`, note: `Inserting about 1MB of data creates a similar amount of WAL, or more. Every change is written once more to the log.` },
        { say: `An UNLOGGED table writes no WAL. Compare the WAL size of the same INSERT. The price: after a crash the table is **emptied**.`, note: `It is faster, but it has no durability. Use it only for temporary or staging data that you can rebuild.` },
        { say: `Look inside the buffer pool. The pages you just wrote are dirty: changed only in memory. They are not in the data file yet, only in the WAL.` },
        { say: `Force a CHECKPOINT. All dirty pages go down to disk and the count drops to 0. The redo_lsn from pg_control_checkpoint() is "the starting point of the next recovery".` },
        { say: `Look at the settings that control WAL and durability.`, note: `This in-browser engine has fsync off, because it runs on browser memory. Never use fsync = off on a production server. It means "it is fine if the data is corrupted after a crash".` },
        { say: `See real crash recovery in a **terminal**. Start the container (first line). After about 5 seconds, connect with psql using the second line (session A).`, note: `Docker Desktop must be running. If you see (END) at the bottom of the output, the result was long and a pager opened. Press q to go back to the prompt.` },
        { say: `Commit one row. Leave a second row uncommitted by keeping the transaction open. Leave the psql window as it is.` },
        { say: `In another terminal window, kill the server by force (SIGKILL, so there is no normal shutdown). Then start it again and read the log.`, note: `What to look for in the log: "database system was not properly shut down; automatic recovery in progress" → "redo starts at …" → "redo done at …" → "database system is ready to accept connections". This is WAL redo. If you paste all three lines at once, recovery may not be finished yet and you may see only the log from before the restart. In that case, wait 2 to 3 seconds and run only the logs command again.` },
        { say: `Query the recovered database. The committed row 1 is alive. The uncommitted row 2 is gone. You have checked Durability and Atomicity in one step.`, note: `If you get the error "the database system is starting up", recovery is still running. Run it again a moment later.` },
        { say: `Remove the container.`, note: `-v also removes the data volume (about 40MB) that the container used. If you leave it out, one orphaned volume piles up each time you practice.` },
      ],
      problems: {
        'd05-p1': {
          prompt: `**Recovery analysis.** wal_log is a simplified WAL (lsn, xid, op, page, new_val). The server died right after LSN 130. Using only the log, decide the fate of each transaction: 'committed' if it has a COMMIT record, 'lost' if not. Order by xid.`,
          hints: [`CHECKPOINT records have a NULL xid. Exclude them first.`, `GROUP BY xid, then ask: "does this group contain at least one COMMIT?"`, `CASE WHEN bool_or(op = 'COMMIT') THEN 'committed' ELSE 'lost' END`],
          explain: `The fate of a transaction depends on one fact: **is the COMMIT record in the WAL on disk?** Transaction 502 started before the checkpoint and kept writing after it, but it has no commit record, so it is lost.`,
        },
        'd05-p2': {
          prompt: `Using the same log, find the **value each page must show** after recovery: the new_val of the UPDATE record with the largest LSN among committed transactions. Leave out pages that have no committed change.`,
          hints: [`The set of committed xids: SELECT xid FROM wal_log WHERE op = 'COMMIT'`, `To get the "last single row" per page, use DISTINCT ON (page) … ORDER BY page, lsn DESC`, `WHERE op = 'UPDATE' AND xid IN (…)`],
          explain: `Transaction 504 wrote 99 to page D, but 504 did not commit, so the 7 written by 501 is the valid value. Pages B and C have no committed change, so the log alone cannot tell us their value (it is the original value).`,
        },
        'd05-p3': {
          prompt: `Using the same log, find the lsn and xid of the **UPDATE records that the restarted server will redo**. Rule: changes before the last CHECKPOINT are already in the data file. So redo every UPDATE **after** it, whether committed or not. Order by lsn.`,
          hints: [`The position of the last checkpoint: SELECT max(lsn) FROM wal_log WHERE op = 'CHECKPOINT'`, `WHERE op = 'UPDATE' AND lsn > (…)`],
          explain: `Redo "repeats history exactly". The changes of the uncommitted transactions 502 and 504 are redone too. In PostgreSQL those versions are simply invisible because they have no commit record, and VACUUM cleans them up later. The older the checkpoint, the longer this list, and the longer recovery takes.`,
        },
      },
      paper: { task: `1. Write the two WAL rules from memory, one sentence each, in Korean and in English. (Hint: "before the data page", "before reporting commit")
2. Draw a horizontal timeline: T1 starts → T1 commits → CHECKPOINT → T2 starts → T2 commits → T3 starts → (crash). Mark on it: where redo starts, the range that is redone, and the fate of T1 / T2 / T3 with the reason for each.
3. Answer each question in one sentence.
   - Why is writing the WAL first faster than writing the data page directly?
   - What gets better and what gets worse if you checkpoint very often?
   - How does the risk of synchronous_commit = off differ from the risk of fsync = off?` },
    },
    'd06-backup-replication': {
      read: `
### Two kinds of backup
| | Logical backup | Physical backup |
|---|---|---|
| Tools | [[pg_dump]], [[pg_dumpall]] | [[pg_basebackup]], pgBackRest, Barman |
| Content | SQL that recreates the data (or an archive equivalent) | A file copy of the data directory + WAL |
| Unit | One table, schema or database at a time | The whole server (cluster) |
| Restore speed | Slow (rows are inserted again and indexes are rebuilt) | Fast (file copy + WAL replay) |
| To another major version | Possible (used for upgrades) | Not possible |
| Point-in-time recovery (PITR) | Not possible: only to the time of the dump | Possible |

### PITR: "Please roll back to 3:12 pm yesterday"
~~~
base backup (Sun 03:00) ───── WAL archive (keeps growing, no gaps) ─────► now
                                        ▲
                    recovery target: Wed 15:12 (just before an accidental DELETE)

recovery = unpack the base backup → replay WAL up to the target time
~~~
With one physical backup and an **unbroken WAL archive** after it, you can go to any point in between.

### Replication
| | Streaming (physical) replication | Logical replication |
|---|---|---|
| What is sent | The WAL bytes as they are | Row-level changes (INSERT / UPDATE / DELETE) |
| Receiver | A read-only copy of the whole server (standby) | Selected tables, in another database that can also be written to |
| Use | High availability (failover), read scaling | Zero-downtime major upgrades, syncing some tables, CDC |

- **Asynchronous (async)** replication (default): the primary does not wait for the standby. It is fast, but a failover can lose the last few transactions.
- **Synchronous (sync)** replication: a commit finishes only after the standby confirms it received the WAL. Nothing is lost, but it is slower, and writes can stop if the standby dies.
- **Replication is not a backup.** Even an accidental DROP TABLE is copied to the standby within a second.

### Goals as numbers: RPO and RTO
- **RPO** (recovery point objective): the **maximum amount of data, measured in time, that you can afford to lose** in a failure. One dump per day → up to 24 hours. WAL archive → a few minutes or less.
- **RTO** (recovery time objective): the **maximum time that recovery is allowed to take**. Restoring a dump of several hundred GB takes hours. Failover to a standby takes tens of seconds.

### Connection pooling
In PostgreSQL, **one connection is one process**. With thousands of connections, memory and context-switch costs slow the server down. Put a pooler such as **PgBouncer** between the application and the database. It reuses a small number of real connections.

> The first rule of a DBA: **a backup you have never restored is not a backup.** Run real restore drills on a regular schedule.
`,
      steps: [
        { say: `The essence of a logical backup is "SQL that recreates the data". Build by hand lines of the same shape that pg_dump produces.` },
        { say: `A backup plan starts with size. Look at the size of the whole database and of the largest tables. These numbers drive backup time and restore time (RTO).` },
        { say: `Check the replication settings and whether this server is a primary or a standby. If pg_is_in_recovery() is false, it is a primary.`, note: `With archive_mode = off there is no WAL archive, so you cannot do PITR. If synchronous_standby_names is empty, all replication is asynchronous.` },
        { say: `A tiny restore drill: make a backup copy, cause an accident, restore, and **verify**. These four steps are one set.` },
        { say: `Use the real tools in a **terminal**. Start the container (first line) and wait about 5 seconds. Then create the shop database and its table.`, note: `Docker Desktop must be running. If the second line gives a connection error, run it again a few seconds later.` },
        { say: `Logical backup: take a custom-format (-Fc) dump with pg_dump. Then use pg_restore -l to read its table of contents.`, note: `The contents list shows TABLE items, TABLE DATA items and CONSTRAINT items_pkey. Definition, data and constraints are stored separately, so you can restore only what you want.` },
        { say: `Cause an accident and restore. If the last SELECT returns 3 rows, the restore drill succeeded.` },
        { say: `Physical backup: pg_basebackup copies the whole server at the file level. The output contains the data files (base) and the WAL created during the backup (pg_wal).`, note: `You see base.tar.gz, pg_wal.tar.gz and backup_manifest. If you add the later WAL archive to this backup, PITR becomes possible.` },
        { say: `Remove the container.`, note: `-v also removes the data volume (about 40MB) that the container used. If you leave it out, one orphaned volume piles up each time you practice.` },
      ],
      problems: {
        'd06-p1': {
          prompt: `**What is our real RPO?** A failure happened at **2025-11-20 15:30**. From backup_history(backup_id, kind, finished_at, ok), find for each kind the time of the last **successful (ok)** backup (last_ok). Also find the span you lose if you recover from it (data_loss = failure time − last_ok). Order by smallest loss.`,
          hints: [`A failed backup (ok = false) is the same as no backup. WHERE ok`, `GROUP BY kind, max(finished_at)`, `timestamp '2025-11-20 15:30' - max(finished_at) gives an interval.`],
          explain: `If nobody noticed that last night's dump failed, pg_dump alone loses more than 37 hours. With a base backup plus a WAL archive, the loss is 5 minutes. Do not monitor "the backup ran". Monitor "the backup succeeded and can be restored".`,
        },
        'd06-p2': {
          prompt: `**Replication lag check.** replica_status is a snapshot with the same columns as the real view pg_stat_replication (application_name, state, sent_lsn, replay_lsn, sync_state). For each replica, find the replay lag in MB: lag_mb = (byte difference between sent_lsn and replay_lsn) ÷ 1024 ÷ 1024, rounded to one decimal place. Show **only replicas over 16MB**, largest lag first.`,
          hints: [`pg_wal_lsn_diff(sent_lsn, replay_lsn) is the number of bytes between two LSNs.`, `round(… / 1024 / 1024, 1)`, `WHERE pg_wal_lsn_diff(sent_lsn, replay_lsn) > 16 * 1024 * 1024`],
          explain: `An LSN is a byte address in the WAL, so the difference of two LSNs is "the amount of WAL not applied yet". If you fail over to an async replica with a large lag, you lose that many commits (that is the RPO at that moment). On a real server, run the same query against pg_stat_replication.`,
        },
      },
      paper: { task: `1. Cover the table. Write the difference between logical and physical backup in five lines: tool, unit, restore speed, moving between versions, PITR support.
2. Draw a PITR timeline: base backup on Sunday 03:00, WAL archive that keeps growing, an accidental DELETE on Wednesday 15:13. Mark the two things you need for recovery and "where to stop the replay".
3. For three setups, write rough RPO and RTO sizes (seconds / minutes / hours) with a one-line reason each.
   - (A) pg_dump only, every day at 02:00
   - (B) Weekly base backup + continuous WAL archive
   - (C) (B) + one synchronous streaming standby
4. In one sentence: why is "we have replication, so we don't need backups" wrong?` },
    },
    'd07-roles-security': {
      cmu: `No matching lecture in CMU 15-445 · PostgreSQL docs "Database Roles", "Privileges", "Row Security Policies"`,
      read: `
### Roles are everything
PostgreSQL has no separate "users" and "groups". Both are **roles**. A role that can log in is a user. A role that is granted to other roles acts as a group.

~~~sql
CREATE ROLE readonly NOLOGIN;                 -- a bundle of privileges (group)
GRANT SELECT ON orders, customers TO readonly;
CREATE ROLE mina LOGIN PASSWORD '…';          -- a person (user)
GRANT readonly TO mina;                       -- mina inherits the privileges of readonly
~~~
Give privileges **to roles, not to people**. Then add people to a role or remove them. Joining, leaving and changing departments each take one line.

### Layers of privileges
| Object | Privileges | Note |
|---|---|---|
| Database | CONNECT | |
| Schema | USAGE (access objects inside), CREATE | Even with table privileges, you cannot access a table without USAGE on its schema |
| Table | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES | Column level is possible too: GRANT SELECT (name, city) ON … |
| Sequence · function | USAGE · EXECUTE | |

- The **owner** and a **superuser** skip privilege checks. If an application connects as a superuser, the whole privilege system becomes meaningless.
- [[GRANT]] applies only to **objects that exist now**. To give privileges automatically on tables you create later, use [[ALTER DEFAULT PRIVILEGES]].
- To take privileges back, use [[REVOKE]].

### Least privilege
Give each role **only the minimum it needs to do its work**. Analysts get SELECT only. The application gets DML only on its own tables. Only a dedicated migration role gets DDL.

### Row-level security (RLS)
Table privileges decide "**which table**". RLS decides "**which rows**".
~~~sql
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY kr_only ON customers FOR SELECT TO kr_manager
  USING (country = 'KR');
~~~
When RLS is on, only the rows that a policy allows are visible. **If no policy matches the role, no rows are visible** (default deny). The owner and superusers skip RLS by default.

### SQL injection
~~~
Dangerous:  "SELECT * FROM users WHERE email = '" + input + "'"
            if input is  x' OR '1'='1  then  →  WHERE email = 'x' OR '1'='1'  →  every row

Safe:       SELECT * FROM users WHERE email = $1     (the input is sent separately as a parameter)
~~~
In a **parameterized query**, the input is treated only as a **value**, never as SQL syntax. The root fix is to never build SQL by joining strings. Least privilege is the second line of defence: it limits the damage if someone gets through.
`,
      steps: [
        { say: `Create a read-only analyst role and give it SELECT on two tables only.` },
        { say: `Become that role with SET ROLE. current_user changes, and the allowed SELECT works.` },
        { say: `You are analyst now. What happens if you try to delete data?`, note: `"permission denied for table orders". Whether it is a mistake or an attack, nothing happens without the privilege.` },
        { say: `A table you were not granted cannot be read either.` },
        { say: `Go back to your original role and check analyst's privileges with a function. This is how you do an audit.` },
        { say: `Row-level security: let kr_manager see only Korean customers. The analyst, who has no policy, sees **0 rows** in the same table (default deny). At the end, go back with RESET ROLE and check everything again.` },
        { say: `SQL injection: compare the same malicious input sent as a parameter (0 rows) and appended to the string (all rows).`, note: `In the parameter version, the whole input is just one string: "an email address like that". In the concatenated version, the input became part of the WHERE condition.` },
      ],
      problems: {
        'd07-p1': {
          prompt: `Create a role **report_reader** for a reporting tool. It cannot log in (NOLOGIN). It can do **SELECT only** on orders and order_items. It cannot access any other table (for example customers).`,
          hints: [`CREATE ROLE report_reader NOLOGIN;`, `GRANT SELECT ON orders, order_items TO report_reader;`, `GRANT ALL or ALL TABLES IN SCHEMA gives more than needed.`],
          explain: `Least privilege means listing only the tables and actions that are needed. A personal account inherits this role with GRANT report_reader TO … .`,
        },
        'd07-p2': {
          prompt: `Create a role **support_agent** (NOLOGIN) for customer support. It may read **only the customer_id, name and city columns** of customers. It must not be able to read personal-data columns such as email.`,
          hints: [`Put the column list in parentheses: GRANT SELECT (column, …) ON table TO role`, `If you grant SELECT on the whole table, every column is opened.`],
          explain: `If a role with column-level privileges runs SELECT *, it gets an error. It must list only the allowed columns. This is often used together with hiding personal data behind a view.`,
        },
        'd07-p3': {
          prompt: `**Multi-tenant isolation.** Turn on row-level security for tenant_notes(note_id, tenant, body). Create a policy so that the role app_user can see **only the rows whose tenant column equals the value of the session setting app.tenant**. Read the session setting with current_setting('app.tenant'). (Grading switches to app_user, sets app.tenant = 'acme', and checks the visible rows. The app_user role and its SELECT privilege are already prepared.)`,
          hints: [`ALTER TABLE tenant_notes ENABLE ROW LEVEL SECURITY;`, `CREATE POLICY name ON tenant_notes FOR SELECT TO app_user USING (…);`, `USING (tenant = current_setting('app.tenant'))`],
          explain: `The application only has to run SET LOCAL app.tenant = … on each request. Even if some query forgets WHERE tenant = … , rows of other customers stay hidden. If you enable RLS but create no policy, you see 0 rows (default deny).`,
        },
      },
      paper: { task: `1. Design a privilege table for a small online shop. Rows: 4 roles (app_rw, analyst_ro, support_agent, migrator). Columns: 4 tables (customers, orders, payments, products). In each cell, write the minimum privilege needed (S / I / U / D / none).
2. From memory, write the SQL that creates the analyst_ro row of that table: CREATE ROLE, GRANT, and the statement that applies automatically to tables you create later.
3. Trace an injection by hand. The code is "… WHERE email = '" + input + "'" and the input is x' OR '1'='1 . Write the finished SQL string exactly, and mark why the WHERE condition is always true.
4. In one sentence: why must an application not connect as a superuser?` },
    },
    'd08-monitoring': {
      cmu: `L04 Buffer Pool · L20 MVCC — observing the lecture concepts as operational metrics`,
      read: `
### The order of work when you hear "the database is slow"
Do not tune by gut feeling. Start with **the facts that the statistics views give you**. PostgreSQL publishes its own state in the [[pg_stat_*]] views.

| Step | Question | Where to look |
|---|---|---|
| 1 | What is running now? Long-running queries? Transactions left open and idle? | [[pg_stat_activity]] |
| 2 | Who is blocking whom? | [[pg_blocking_pids()]], [[pg_locks]] |
| 3 | Which queries use the most total time? | [[pg_stat_statements]] |
| 4 | Is a big table scanned without an index? | [[pg_stat_user_tables]]: seq_scan, seq_tup_read, idx_scan |
| 5 | Are dead tuples piling up? Is autovacuum running? | [[pg_stat_user_tables]]: n_dead_tup, last_autovacuum |
| 6 | What takes up space? Which indexes are unused? | [[pg_total_relation_size()]], [[pg_stat_user_indexes]] |

### Reading state in pg_stat_activity
| state | Meaning | Warning sign |
|---|---|---|
| active | A query is running | Old query_start → slow query |
| idle | Waiting for the next command | Normal (a connection resting in the pool) |
| **idle in transaction** | After BEGIN, doing nothing | **The most dangerous.** It holds locks and blocks VACUUM |

Tools to react: [[pg_cancel_backend(pid)]] (cancels only the running query) and [[pg_terminate_backend(pid)]] (ends the session). Settings to prevent it: [[idle_in_transaction_session_timeout]] and [[statement_timeout]].

### pg_stat_statements: the most valuable extension
It groups queries that differ only in constants (normalization). It accumulates the call count, total time and average time. Start from the **top by total time (total_exec_time)**. A 5 ms query that runs ten million times a day is often a bigger problem than a query that takes 2 seconds once.

### Traps when reading the numbers
- Statistics are **cumulative since the last reset**. Read ratios and trends, not absolute values.
- A seq scan on a small table is normal (it is faster than an index). Suspect a missing index only when a **big table has a huge seq_tup_read**.
- An index with idx_scan = 0 is a burden that only costs write time. But do not drop PRIMARY KEY / UNIQUE indexes, because they enforce a constraint.
- Foreign key columns do **not get an index automatically**. Every DELETE / UPDATE of a parent row then scans the whole child table.

> The last step of diagnosis is always the same: once you find the culprit query, confirm the **root cause** with EXPLAIN (ANALYZE, BUFFERS) and fix it.
`,
      steps: [
        { say: `Look at the sessions running now. This in-browser engine has only one connection, so you see only your own session. On a real server you use the same query.` },
        { say: `Run a small workload, then look at the table statistics. The events table has no index on user_id, so every lookup scans the whole table. seq_tup_read is the evidence.`, note: `The seq_tup_read of events grows by about 95,000 (the number of rows in the table) per lookup. It means the engine reads everything each time to find a few hundred rows of one user. The orders lookup uses the primary key index, so only idx_scan grows.` },
        { say: `See what takes up space. Look at the table itself (heap) and the indexes separately.` },
        { say: `Create a useless index, then catch it with a query that finds "indexes that were never used". Exclude UNIQUE indexes, because they enforce a constraint.` },
        { say: `Turn on pg_stat_statements, reset the statistics, and run the workload again.` },
        { say: `Look at the result ordered by total execution time. Notice that three queries with different user_id values were normalized to $1 and grouped into **one row (calls = 3)**.` },
        { say: `Watch dead tuples: UPDATE some rows, then look at the dead ratio and the last vacuum time. This in-browser engine has no autovacuum process, so the time stays NULL.`, note: `In production, if dead_pct stays high and last_autovacuum is old, first check whether a long-open transaction is blocking VACUUM (query 1).` },
      ],
      problems: {
        'd08-p1': {
          prompt: `**Find the problem sessions.** activity_snapshot is a copy of pg_stat_activity taken at **2025-11-20 15:30:00** (pid, usename, state, xact_start, query_start, query). Find the sessions that match one of these: (1) 'idle in transaction' and the transaction has been open for more than 5 minutes, (2) 'active' and the query started more than 1 minute ago. xact_age = 15:30:00 − xact_start, oldest first.`,
          hints: [`timestamp '2025-11-20 15:30:00' - xact_start is an interval. Compare it with interval '5 minutes'.`, `Wrap each of the two conditions in parentheses and join them with OR.`, `ORDER BY xact_age DESC`],
          explain: `The first one to handle is 102, which has been idle in transaction for 80 minutes. It likely holds a lock on an orders row and blocks the UPDATE of 106. It also blocks VACUUM. On a real server, use now() instead of a timestamp constant.`,
        },
        'd08-p2': {
          prompt: `**Table health check.** stat_snapshot is a copy of pg_stat_user_tables (relname, n_live_tup, n_dead_tup, seq_scan, idx_scan). For each table, find dead_pct = 100 × dead ÷ (live + dead), rounded to one decimal place, and a verdict. Verdict rules: 'vacuum' if dead_pct is 20 or more, 'missing index?' if seq_scan > idx_scan and n_live_tup is 50000 or more, 'both' if both are true, otherwise 'ok'. Order by relname.`,
          hints: [`To avoid integer division, multiply by 100.0.`, `CASE picks the first branch that is true, from the top. Put the narrowest condition (both) first.`, `customers has more seq scans, but it is a small table, so it is normal.`],
          explain: `Turning numbers into rules is the heart of monitoring. The thresholds (20%, 50,000 rows) differ between organizations. But the two axes, "dead ratio" and "seq scans on big tables", are the same everywhere.`,
        },
        'd08-p3': {
          prompt: `**Challenge: find foreign keys without an index.** Query the real catalogs of the practice database. Find every foreign key in the public schema that has **no index starting with that column**. Catalogs to use: pg_constraint(contype = 'f', conrelid, conkey), pg_attribute(attrelid, attnum, attname), pg_index(indrelid, indkey). Order by table name, then column name.`,
          hints: [`FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`, `The table name is c.conrelid::regclass::text`, `AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])  (conkey counts from 1, indkey counts from 0.)`],
          explain: `order_items.order_id is not in the list, because it is the first column of the primary key (order_id, line_no). All the other foreign keys have no index. This is why lookups by orders.customer_id or events.user_id are slow in this practice database. It is one of the first check queries to run when you take over a new database.`,
        },
      },
      paper: { task: `1. Cover the table. Write from memory the six steps of the "the database is slow" checklist. For each step, give the view (or function) name and one or two columns you must look at.
2. Read the pg_stat_activity summary below and answer. Which session should you handle first? With which tool (cancel / terminate)? Why?

| pid | state | xact_age | query |
|---|---|---|---|
| 201 | active | 00:00:02 | SELECT … FROM products |
| 202 | idle in transaction | 02:15:00 | UPDATE inventory … |
| 203 | active | 00:14:00 | UPDATE inventory … (wait_event_type = Lock) |
| 204 | idle | — | COMMIT |

3. One sentence each: (1) why you do not treat a seq scan on a small table as a problem, (2) what to check before dropping an index with idx_scan = 0, (3) why a foreign key column needs an index.` },
    },
  },
};
