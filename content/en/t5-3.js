export default { lessons: {
    'r11-serializability': {
      read: `
### A transaction is a list of reads and writes
Concurrency control theory does not look at what a transaction computes. It only looks at which objects the transaction **reads (R)** and which objects it **writes (W)**. A transaction T1 that transfers money from account A to account B is written like this: R(A) W(A) R(B) W(B).

### Schedules
A **schedule** lists the operations of several transactions in the order they ran.

- **Serial schedule**: one transaction finishes completely before the next one starts. Nothing is interleaved.
- **Serializable schedule**: the operations are interleaved, but the result equals the result of **some** serial schedule.

Different serial schedules can give different results. "Transfer, then interest" and "interest, then transfer" leave different balances. Both are still considered correct. The database does not promise a particular order. It only promises that the result is the same as running the transactions one after another.

### Conflicting operations
Two operations **conflict** when all three conditions hold.

1. They belong to different transactions.
2. They touch the same object.
3. At least one of them is a write.

So there are only three kinds of conflict: R-W, W-R and W-W. R-R is not a conflict. If you swap two conflicting operations, the result can change. If you swap two non-conflicting operations, the result stays the same.

### Testing with a precedence graph
If you can turn a schedule into a serial schedule by swapping only non-conflicting operations, the schedule is **conflict serializable**. You test this with a **precedence graph**.

- Draw one node for each transaction.
- If an operation of Ti conflicts with an operation of Tj and the Ti operation ran first, draw an edge Ti → Tj.
- If the graph has **no cycle, the schedule is conflict serializable**. Any order that follows the arrows is a serial order with the same result.

For example, look at this schedule.

| Time | T1 | T2 |
|---|---|---|
| 1 | R(A) | |
| 2 | | R(A) |
| 3 | W(A) | |
| 4 | | W(A) |

List every conflicting pair. R1(A) at time 1 and W2(A) at time 4: T1 → T2. R2(A) at time 2 and W1(A) at time 3: T2 → T1. W1(A) at time 3 and W2(A) at time 4: T1 → T2.

~~~fig
{ "type": "graph", "caption": "T1 → T2 and T2 → T1 exist together, so there is a cycle. The schedule is not serializable. This is a lost update.", "nodes": ["T1", "T2"], "edges": [["T1", "T2", "A"], ["T2", "T1", "A"]] }
~~~

Now take R1(A) W1(A) R2(A) W2(A) R1(B) W1(B) R2(B) W2(B). The operations are interleaved, but T1 comes first on both A and B. So the only edge is T1 → T2. There is no cycle, so the schedule is equivalent to "T1, then T2".

A broader idea is view serializability. It is too hard to test, so real systems do not use it. Just remember the name.

### Anomalies written as schedules
| Name | Schedule | What goes wrong |
|---|---|---|
| lost update | R1(A) R2(A) W1(A) W2(A) | The value T1 wrote is overwritten and lost |
| dirty read | W1(A) R2(A), then T1 aborts | T2 read a value that never existed |
| unrepeatable read | R1(A) W2(A) R1(A) | T1 reads the same object twice and gets different values |
| write skew | R1(A) R1(B) R2(A) R2(B) W1(A) W2(B) | Each transaction writes a different object and keeps the rule on its own, but together they break it |

Only the dirty read is different. Its precedence graph has no cycle, and the problem appears when T1 aborts. For the other three, the graph has a cycle. You can reproduce them yourself with two sessions in [DBA track · Isolation levels and anomalies](#/l/d02-isolation-levels).

> In an interview, answer like this: "Serializable means the result equals some serial execution. If the precedence graph has no cycle, the schedule is conflict serializable."
`,
      steps: [
        { say: `If you just run one statement, that statement is one transaction. Ask for the transaction id twice and you get two different ids.` },
        { say: `If you wrap statements in BEGIN and COMMIT, all of them belong to the same transaction. This is what the theory calls "the operations of T1".`, note: `a and b have the same id.` },
        { say: `Now run one serial schedule yourself. T1 moves 100 from account 1 to account 2. T2 adds 10% interest to both accounts. First the order is "T1, then T2". The engine in this app has only one connection, so it cannot really interleave two transactions. It only imitates the order and rolls back at the end with ROLLBACK.`, note: `Account 1 has 990.00 and account 2 has 660.00.` },
        { say: `Now the order is "T2, then T1". Before you run it, predict the result: will the balances be the same as in the previous step?`, note: `Account 1 has 1000.00 and account 2 has 650.00. The balance of each account differs from the previous step, but the total is 1650 in both. Both serial orders are correct results. Serializable means the result equals one of these two.` },
        { say: `Check the default isolation level of PostgreSQL. The default is not serializable.`, note: `It is read committed. At this level, schedules that are not serializable can really happen. If you want serializability, you must start the transaction as SERIALIZABLE.` },
      ],
      problems: {
        'r11-p1': {
          prompt: `Which pair of operations **conflicts**?`,
          choices: [`R(A) of T1 and R(A) of T2`, `W(A) of T1 and R(B) of T2`, `R(A) of T1 and W(A) of T2`, `R(A) of T1 and W(A) of T1`],
          explain: `A conflict needs three things: different transactions, the same object, and at least one write. R(A) and W(A) of different transactions meet all three. The first choice is two reads, so swapping them does not change the result. The second touches different objects. The fourth is two operations of the same transaction.`,
        },
        'r11-p2': {
          prompt: `With **4** transactions, how many **serial schedules** are possible in total?`,
          unit: `schedules`,
          hints: [`The number of serial schedules equals the number of ways to put the transactions in a line.`, `4 × 3 × 2 × 1`],
          explain: `A serial schedule runs each transaction as a whole, one after another. So the count is the number of ways to line them up: 4! = 24. A serializable schedule only has to match one of these 24.`,
        },
        'r11-p3': {
          prompt: `How many edges does the **precedence graph** of the schedule below have? Count edges in the same direction only once.

| Time | Operation |
|---|---|
| 1 | T1: R(A) |
| 2 | T2: W(A) |
| 3 | T2: R(B) |
| 4 | T3: W(B) |
| 5 | T3: R(C) |
| 6 | T1: W(C) |`,
          unit: `edges`,
          hints: [`Go object by object. Only times 1 and 2 touch A.`, `For each conflicting pair, draw an arrow from the operation that ran first to the one that ran later.`],
          explain: `On A, R1(A) runs before W2(A), so T1 → T2. On B, R2(B) runs before W3(B), so T2 → T3. On C, R3(C) runs before W1(C), so T3 → T1. There are three edges.`,
        },
        'r11-p4': {
          prompt: `Is the schedule R1(A) W2(A) R2(B) W3(B) R3(C) W1(C) conflict serializable?`,
          choices: [`Yes. It gives the same result as the serial schedule T1, T2, T3`, `Yes. The three transactions write different objects`, `No. The precedence graph has the cycle T1 → T2 → T3 → T1`, `No. A schedule with three or more transactions can never be serializable`],
          explain: `The edges are T1 → T2, T2 → T3 and T3 → T1, so they go around in a circle. Whichever transaction you put first, some other transaction must come before it. So no serial order gives the same result. Even if the objects are different, an edge appears whenever one transaction writes something another one read.`,
        },
        'r11-p5': {
          prompt: `What does it guarantee when the precedence graph has **no cycle**?`,
          choices: [`The result of this schedule equals the result of some serial schedule`, `No deadlock happens during execution`, `Every transaction commits without aborting`, `This schedule is the fastest of all possible execution orders`],
          explain: `With no cycle, the schedule is conflict serializable, and any order that follows the arrows is a serial order with the same result. Deadlocks are detected not by the precedence graph but by the waits-for graph, which shows who waits for whose lock. Do not mix up the two graphs.`,
        },
      },
      paper: { task: `Copy schedule S1 below onto paper and analyze it.

| Time | T1 | T2 | T3 |
|---|---|---|---|
| 1 | R(A) | | |
| 2 | | R(B) | |
| 3 | W(A) | | |
| 4 | | | R(A) |
| 5 | | W(B) | |
| 6 | | | W(B) |

1. List every conflicting pair of operations on objects A and B. For each pair, write which one runs first.
2. Draw the precedence graph.
3. Decide whether the schedule is conflict serializable. If it is, list **all** serial orders that give the same result.
4. Schedule S2 is schedule S1 plus "time 7 — T1: W(B)" at the end. Draw the new edges and decide again.`, answer: `**1. Conflicting pairs**
- A: W1(A) (time 3) and R3(A) (time 4) → T1 runs first. R1(A) and R3(A) are both reads, so they do not conflict.
- B: R2(B) (time 2) and W3(B) (time 6) → T2 runs first. W2(B) (time 5) and W3(B) (time 6) → T2 runs first.

**2. Precedence graph of S1**

~~~fig
{ "type": "graph", "caption": "S1: T1 → T3, T2 → T3. There is no cycle.", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T3", "A"], ["T2", "T3", "B"]] }
~~~

**3. Decision** The schedule is conflict serializable. T3 only has to come last, so there are two serial orders: T1, T2, T3 and T2, T1, T3. There is no edge between T1 and T2, so either one can go first.

**4. S2** W1(B) at time 7 conflicts with the earlier R2(B), W2(B) and W3(B). The new edges are T2 → T1 and T3 → T1.

~~~fig
{ "type": "graph", "caption": "S2: T1 → T3 and T3 → T1 form a cycle.", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T3", "A"], ["T2", "T3", "B"], ["T2", "T1", "B"], ["T3", "T1", "B"]] }
~~~

The cycle T1 → T3 → T1 appears, so S2 is not conflict serializable.` },
      cards: [
        { q: `What is a serializable schedule?`, a: `It is a schedule whose operations are interleaved, but whose result equals the result of some serial schedule. The transactions ran concurrently, yet the outcome looks as if they ran one after another.` },
        { q: `What are the three conditions for two operations to conflict?`, a: `They belong to different transactions, they touch the same object, and at least one of them is a write. So only R-W, W-R and W-W conflict. R-R does not.` },
        { q: `How do you draw a precedence graph, and what does it tell you?`, a: `For each conflicting pair, draw an edge from the transaction that ran first to the one that ran later. If there is no cycle, the schedule is conflict serializable, and the order of the arrows is a serial order with the same result.` },
        { q: `How do you write a lost update as a schedule? Why is it not serializable?`, a: `It is R1(A) R2(A) W1(A) W2(A). The edges T1 → T2 and T2 → T1 both appear, so the graph has a cycle.` },
        { q: `How is write skew different from a lost update?`, a: `The two transactions write different objects. The writes do not conflict with each other, but each transaction changes something the other one read, so the precedence graph has a cycle. A method that only catches conflicts on the same row cannot prevent it.` },
      ],
    },
    'r12-2pl-occ': {
      read: `
### Two attitudes
There are two broad ways to produce only serializable schedules. The **pessimistic** approach assumes conflicts will happen, so it locks in advance. The **optimistic** approach runs first and aborts if a problem appears.

### Locks and compatibility
To read, a transaction gets a **shared lock (S)**. To write, it gets an **exclusive lock (X)**.

| | S request | X request |
|---|---|---|
| Another transaction holds S | Granted | Wait |
| Another transaction holds X | Wait | Wait |

### Two-phase locking (2PL)
Using locks is not enough. You need one more rule: **after a transaction releases any lock, it may not acquire a new lock.** So a transaction has two phases.

~~~fig
{ "type": "boxes", "rows": [
  { "label": "2PL", "cells": [ { "t": "Growing phase", "sub": "only acquires locks", "c": "accent", "w": 3 }, { "t": "Shrinking phase", "sub": "only releases locks", "c": "warn", "w": 2 } ] },
  { "label": "strict 2PL", "cells": [ { "t": "Growing phase", "sub": "only acquires locks", "c": "accent", "w": 4 }, { "t": "Commit", "sub": "release all at once", "c": "ok", "w": 1 } ] }
], "caption": "The two phases of 2PL. Strict 2PL holds its locks until the end." }
~~~

Here is a simplified reason. An edge Ti → Tj in the precedence graph means that Tj got a lock after Ti released it. For a cycle to form, Ti would have to release a lock and then acquire another one. 2PL forbids that. So **every schedule that follows 2PL is conflict serializable**.

Basic 2PL may release locks before commit. Then another transaction can read an uncommitted value. If the original transaction aborts, the reader must abort too. This is a **cascading abort**. **Strict 2PL** prevents this by holding write locks until commit or abort.

### Deadlocks
With 2PL, a deadlock can happen when transactions wait for each other's locks. There are two ways to deal with it.

- **Detection**: build a waits-for graph. If Ti waits for a lock held by Tj, draw Ti → Tj. If there is a cycle, pick one transaction and abort it.
- **Prevention**: use the start time of each transaction as its priority, so that a cycle can never form.

| Scheme | Requester is older | Requester is younger |
|---|---|---|
| wait-die | It waits | It aborts itself |
| wound-wait | It aborts the lock holder | It waits |

### Timestamp ordering (T/O)
This method uses no locks. A transaction gets a timestamp TS when it starts. Each object records R-TS, the timestamp of the last reader, and W-TS, the timestamp of the last writer. The rule is: "if I conflict with something a transaction from my future already did, I abort."

- Read: if TS is smaller than W-TS, abort. Otherwise read and raise R-TS.
- Write: if TS is smaller than R-TS or W-TS, abort. Otherwise write and set W-TS.

Example: T2 with TS 2 writes A, so W-TS(A) = 2. Later T1 with TS 1 tries to read A. Since 1 < 2, T1 aborts and restarts with a new timestamp.

### Optimistic concurrency control (OCC)
It has three phases. In the **read phase**, a transaction reads and writes in its own private workspace and records what it read and wrote. In the **validation phase**, at commit time, the system checks that there was no conflict with other transactions. In the **write phase**, if validation passes, the changes are applied. Otherwise the transaction aborts and runs again. When conflicts are rare, OCC is fast because there is no lock cost. When conflicts are frequent, a lot of work is wasted.

### What PostgreSQL really does
PostgreSQL does not use textbook strict 2PL as it is.

- **Reads** take no locks. They see an MVCC snapshot. So readers and writers do not block each other.
- **Writes** take row-level locks and hold them until the transaction ends. A second transaction that wants to change the same row waits.
- **SERIALIZABLE** is SSI (Serializable Snapshot Isolation). It tracks who read what. When it sees a dangerous dependency, it aborts one of the transactions. It is closer to the optimistic approach.

You can practice in [DBA track · Locks and deadlocks](#/l/d04-locks-deadlocks) and [DBA track · MVCC internals and VACUUM](#/l/d03-mvcc-vacuum).

> In an interview, answer like this: "2PL locks and waits, so deadlocks can happen. OCC and timestamp ordering run first and abort on conflict. PostgreSQL uses MVCC plus row locks for writes."
`,
      steps: [
        { say: `See which locks a single UPDATE takes. pg_locks lists the locks that exist right now. Run an UPDATE that does not change any value, query the locks of your own session before the commit, and then roll back.`, note: `You see a RowExclusiveLock on accounts (table level) and an ExclusiveLock on your own transaction id. The AccessShareLock in pg_locks was taken by that query itself. The information "row 1 is locked" is not in this list.` },
        { say: `Where is a row lock recorded? Lock row 1 with SELECT … FOR UPDATE and look at the hidden column xmax.`, note: `The xmax of row 1 equals my_txid. PostgreSQL writes a row lock into the row itself, not into an in-memory lock table. So the lock table does not overflow even if you lock millions of rows.` },
        { say: `See when a lock is released. Take a SHARE lock on the table (the textbook S lock), commit, and count again.`, note: `Before the commit there is a ShareLock. After the commit there are 0. PostgreSQL has no UNLOCK TABLE command. Locks are released all at once when the transaction ends. This has the same shape as the "hold until the end" of strict 2PL.` },
        { say: `PostgreSQL detects deadlocks. It does not prevent them. Check how long it waits for a lock before it inspects the waits-for graph.`, note: `It is 1s. When a lock wait lasts longer than one second, PostgreSQL checks the waits-for graph for a cycle. If there is one, it aborts one transaction. A real deadlock needs two sessions, so we cover it in the terminal exercise of the DBA track.` },
        { say: `Under SERIALIZABLE, reads are recorded too. Read the table and then look for SIReadLock.`, note: `There is an SIReadLock on accounts. Despite the name, it blocks nobody. It is only a mark that says "this transaction read this". SSI uses these marks to find dangerous dependencies.` },
      ],
      problems: {
        'r12-p1': {
          prompt: `Which transaction **breaks the 2PL rule**? (lock-S means getting a shared lock, lock-X means getting an exclusive lock.)`,
          choices: [`lock-S(A), lock-X(B), unlock(A), unlock(B)`, `lock-X(A), unlock(A), lock-S(B), unlock(B)`, `lock-S(A), lock-S(B), unlock(B), unlock(A)`, `lock-X(A), lock-X(B), then unlock both at commit`],
          explain: `The second one releases the lock on A and then acquires a new lock on B. It acquires a lock after it entered the shrinking phase, so it violates 2PL. All the others only acquire first and only release afterwards. The order of the unlocks and the kind of lock do not matter for the 2PL rule.`,
        },
        'r12-p2': {
          prompt: `The younger transaction T2 (TS = 9) requests a lock held by the older transaction T1 (TS = 5). What happens under **wait-die**?`,
          choices: [`T2 waits`, `T2 aborts itself`, `T1 aborts`, `Both T1 and T2 abort`],
          explain: `In wait-die, only an older requester may wait. A younger requester aborts itself (it "dies"). "T2 waits" is what wound-wait does. In both schemes waiting goes in only one direction, so the waits-for graph never gets a cycle.`,
        },
        'r12-p3': {
          prompt: `Process the operations below in order with the basic timestamp ordering (T/O) rules. TS(T1) = 10, TS(T2) = 20, TS(T3) = 30, and at first R-TS(A) = W-TS(A) = 0. Do not use the Thomas write rule. **How many transactions abort?**

| Step | Operation |
|---|---|
| 1 | T2: R(A) |
| 2 | T3: W(A) |
| 3 | T1: R(A) |
| 4 | T2: W(A) |`,
          unit: `transactions`,
          hints: [`Follow the operations and update R-TS(A) and W-TS(A) after each one.`, `A read aborts if TS < W-TS. A write aborts if TS < R-TS or TS < W-TS.`],
          explain: `Step 1: 20 ≥ W-TS 0, so the read succeeds and R-TS(A) = 20. Step 2: 30 ≥ 20 and 30 ≥ 0, so the write succeeds and W-TS(A) = 30. Step 3: TS 10 of T1 < W-TS 30, so T1 aborts. Step 4: TS 20 of T2 < W-TS 30, so T2 aborts. T1 and T2 abort, which is two transactions.`,
        },
        'r12-p4': {
          prompt: `In PostgreSQL, why does a SELECT **not wait** when it reads a row that another transaction is updating?`,
          choices: [`SELECT also takes a shared lock, but it releases it right after reading`, `SELECT uses an MVCC snapshot, not a lock, and reads the committed version`, `The UPDATE does not take its lock until it commits`, `The system reorders operations so that the SELECT runs after the UPDATE finishes`],
          explain: `A read in PostgreSQL takes no row lock. An UPDATE does not erase the old version. It creates a new version, so the reader simply reads the committed version that is visible in its own snapshot. The first choice describes READ COMMITTED in a lock-based system. It does not fit PostgreSQL.`,
        },
        'r12-p5': {
          prompt: `In the setup step, you ran an UPDATE on one row of accounts and have not committed yet. Use pg_locks to get the mode of the table-level lock that this session holds **on the accounts table**.`,
          hints: [`To see only the locks of your own session, use pid = pg_backend_pid()`, `A table-level lock has locktype = 'relation'.`, `To filter by table name, use relation = 'accounts'::regclass`],
          explain: `An UPDATE takes a RowExclusiveLock on the table. Despite its name, it does not lock rows. It is a table-level mark that says "rows of this table are being changed", and it does not conflict with the UPDATE of another transaction. The real row lock is recorded in the xmax of the row.`,
        },
      },
      paper: { task: `Three transactions each hold one exclusive lock: T1 holds A, T2 holds B, and T3 holds C. Then they request locks in this order.

1. T1 requests B.
2. T2 requests C.
3. T3 requests A.

Answer on paper.

1. Draw the waits-for graph for the moment when all three requests are waiting. Is it a deadlock?
2. With detection, what does the database do?
3. The timestamps are TS(T1) = 1, TS(T2) = 2, TS(T3) = 3 (smaller means older). With **wait-die**, how is each of the three requests handled?
4. In the same situation, how are they handled with **wound-wait**?`, answer: `**1. Waits-for graph**

~~~fig
{ "type": "graph", "caption": "T1 waits for T2, T2 waits for T3, and T3 waits for T1. It is a cycle, so it is a deadlock.", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T2", "B"], ["T2", "T3", "C"], ["T3", "T1", "A"]] }
~~~

**2. Detection** When it finds the cycle, it aborts one transaction (the victim) so that its locks are released. The others continue, and the aborted transaction must run again.

**3. wait-die** An older requester waits. A younger requester aborts itself.

| Request | Requester and holder | Result |
|---|---|---|
| T1 requests B | T1 (1) is older than T2 (2) | T1 waits |
| T2 requests C | T2 (2) is older than T3 (3) | T2 waits |
| T3 requests A | T3 (3) is younger than T1 (1) | T3 aborts |

When T3 aborts, it releases C. T2 gets C and finishes. Then T1 gets B. The cycle is never completed.

**4. wound-wait** An older requester aborts the lock holder. A younger requester waits.

| Request | Requester and holder | Result |
|---|---|---|
| T1 requests B | T1 (1) is older than T2 (2) | T2 aborts and T1 gets B |
| T2 requests C | T2 has already aborted | The request never happens |
| T3 requests A | T3 (3) is younger than T1 (1) | T3 waits |

When T1 finishes, T3 gets A. In both schemes the oldest transaction, T1, never aborts. An aborted transaction restarts with its original timestamp. So it eventually becomes the oldest transaction and runs to the end.` },
      cards: [
        { q: `What is the rule of 2PL in one sentence? What are its two phases called?`, a: `After a transaction releases any lock, it does not acquire a new lock. The phases are the growing phase, which only acquires locks, and the shrinking phase, which only releases locks. If you follow it, the schedule is guaranteed to be conflict serializable.` },
        { q: `What does strict 2PL add to basic 2PL, and what does it prevent?`, a: `It holds write locks until commit or abort. Nobody can read an uncommitted value, so there are no cascading aborts.` },
        { q: `What is the difference between wait-die and wound-wait?`, a: `wait-die: an older requester waits, and a younger requester aborts itself. wound-wait: an older requester aborts the younger lock holder, and a younger requester waits. Both are deadlock prevention schemes.` },
        { q: `What are the three phases of OCC, and when does it work well?`, a: `Read phase (run in a private workspace), validation phase (check for conflicts at commit time), and write phase (apply the changes if validation passes). It works well when conflicts are rare, because there is no lock cost. It works badly when conflicts are frequent, because retries pile up.` },
        { q: `Why do reads not block writes in PostgreSQL? How is SERIALIZABLE implemented?`, a: `Reads take no locks. They read the committed version from an MVCC snapshot. Only writes take row locks. SERIALIZABLE is not strict 2PL. It is SSI (Serializable Snapshot Isolation), which tracks what was read and aborts one transaction when it sees a dangerous dependency.` },
      ],
    },
    'r13-wal-aries': {
      read: `
### Why we need recovery
A change happens first in the buffer pool in memory. The data file on disk is updated later. This gives two design choices.

- **steal**: may the system write a page changed by an uncommitted transaction to disk? If yes, it needs **undo** after a crash to roll that change back.
- **force**: must the system write every page changed by a transaction to disk at commit? If not (no-force), it needs **redo** after a crash to re-apply committed changes.

| | force | no-force |
|---|---|---|
| no-steal | Needs neither undo nor redo. Slowest | Needs redo |
| steal | Needs undo | Needs both undo and redo. Fastest |

Most databases use **steal + no-force**. They can use the buffer pool freely, and commits are fast. The log is the mechanism that pays for this.

### The WAL rules
**Write-ahead logging (WAL)** has two rules.

1. Before a data page is written to disk, the log record that describes its change must already be on disk.
2. A commit is complete only after the commit log record is written to disk.

The log is append-only, so writing it is fast. It is much cheaper than writing scattered data pages every time.

### Log records and LSNs
A log record holds a number (**LSN**, log sequence number), the transaction, the page, the value before the change (for undo) and the value after the change (for redo). Two numbers enforce rule 1.

- **pageLSN**: stored in each page. It is the LSN of the last log record that changed this page.
- **flushedLSN**: the LSN of the last log record written to disk.

A page can be flushed to disk only when **pageLSN ≤ flushedLSN**.

~~~fig
{ "type": "boxes", "rows": [
  { "label": "WAL", "cells": [ { "t": "10", "sub": "T1 UPDATE P1", "c": "ok" }, { "t": "20", "sub": "T2 UPDATE P2", "c": "ok" }, { "t": "30", "sub": "T1 COMMIT", "c": "ok" }, { "t": "40", "sub": "T2 UPDATE P1", "c": "muted" } ], "note": "Green is the part already on disk (flushedLSN = 30). Gray is still only in memory." },
  { "label": "Buffer pool", "cells": [ { "t": "P1", "sub": "pageLSN 40", "c": "warn" }, { "t": "P2", "sub": "pageLSN 20", "c": "accent" } ], "note": "P1 cannot be flushed yet because 40 > 30. P2 can be flushed." }
], "caption": "How pageLSN and flushedLSN enforce the WAL rule" }
~~~

### Checkpoints
If recovery had to read the whole log from the start, it would take too long. A **checkpoint** periodically writes "the transactions running now and the pages not yet flushed" into the log. Recovery can then start near the last checkpoint.

### The three phases of ARIES
ARIES is the standard recovery algorithm for steal + no-force. It uses two tables. The **active transaction table** holds transactions that have not finished. The **dirty page table** holds pages not yet written to disk, together with the LSN that first dirtied each page (recLSN).

1. **Analysis**: read the log forward from the last checkpoint and rebuild the two tables. This separates the committed transactions (winners) from the unfinished ones (losers).
2. **Redo**: read forward from the smallest recLSN in the dirty page table and re-apply every change. This includes the changes of losers. It restores the exact state right before the crash, so we say it "repeats history". If the pageLSN of the page on disk is greater than or equal to the LSN of the record, the change is already applied, so skip it.
3. **Undo**: roll back the changes of the losers, going backward through the log. For each undone change, write a **compensation log record (CLR)**. If the system crashes again during recovery, it will not undo the same change twice.

Suppose a crash happens in the state of the figure above. LSN 40 was only in memory, so it is lost. That is fine. Because of the WAL rule, that change to P1 could not have reached disk either. T1 is a winner and T2 is a loser. Redo re-applies 10 and 20. Undo rolls back 20 of T2.

### How PostgreSQL differs
The WAL of PostgreSQL is **redo-only**. Recovery just re-applies the WAL from the point the last checkpoint names, and there is no undo phase. The reason is MVCC. An UPDATE does not overwrite the old version. It creates a new version. A version made by an aborted transaction is judged "aborted" and is invisible, but it stays in place until VACUUM removes it later. So PostgreSQL follows the same principles as ARIES (log first, repeat history with redo), but it is not textbook ARIES. For a hands-on view, see [DBA track · WAL and crash recovery](#/l/d05-wal-recovery).

> In an interview, answer like this: "WAL is the rule that the log goes to disk before the data. After a crash, ARIES recovers in the order analysis, redo, undo."
`,
      steps: [
        { say: `Look at the current position in the WAL. An LSN is a position (a byte address) inside the WAL. insert_lsn is the end of the log. flush_lsn is the point up to which the log is written to disk.`, note: `flush_lsn is the flushedLSN of the text. When the system is idle, the two values are equal.` },
        { say: `See how far one write pushes the log. Query the end of the log before and after an UPDATE.`, note: `after_lsn is larger than before_lsn. You changed only one row, but a change record and a commit record were added to the log. A plain SELECT does not move it.` },
        { say: `Now the pageLSN. Use the pageinspect extension to read the header of page 0 of accounts.`, note: `page_lsn is the position of the last log record that changed this page. It is always less than or equal to log_end. log_end is larger because commit records and other changes kept piling up in the log afterwards.` },
        { say: `Run a checkpoint yourself and see where recovery would start reading the log.`, note: `redo_lsn is the point where recovery would start re-applying the WAL after a crash. The more often checkpoints happen, the shorter recovery becomes, and the more write load you carry in normal operation.` },
        { say: `Look at the settings related to durability.`, note: `synchronous_commit = on is WAL rule 2: the commit is reported as complete only after the commit record is on disk. fsync shows as off because the engine of this app is a practice engine that runs in browser memory. On a real server, turning fsync off can corrupt your data in a crash.` },
        { say: `Look for the trace that shows PostgreSQL has no undo. Change one row, run ROLLBACK, and look inside the page.`, note: `Even after the rollback, the new version made by that transaction is still at the end of the page. PostgreSQL does not write the aborted change back. It only records that the transaction aborted, and readers ignore that version. So crash recovery needs no undo phase either.` },
      ],
      problems: {
        'r13-p1': {
          prompt: `What does the **WAL rule** require?`,
          choices: [`Write the data page to disk first, then write the log of that change`, `A data page can be written to disk only after the log that describes its change is on disk`, `At commit, write every data page the transaction changed to disk`, `Write the log and the data page to disk at the same time in a single write`],
          explain: `As the name says, the log comes first (write-ahead). If only the log is on disk, the data page can be written later and recovery still works. The third choice is the force policy. WAL is the method we use to avoid that expensive force.`,
        },
        'r13-p2': {
          prompt: `The buffer pool policy is **steal + no-force**. What does crash recovery need?`,
          choices: [`Only redo`, `Only undo`, `Both redo and undo`, `Neither`],
          explain: `With steal, uncommitted changes may already be on disk, so we need undo. With no-force, committed changes may not be on disk yet, so we need redo. "Only redo" is the case of no-steal + no-force.`,
        },
        'r13-p3': {
          prompt: `A crash happened right after the log below was written. The dirty page table at the crash is P3 (recLSN 20), P5 (recLSN 40) and P7 (recLSN 50). P5 was flushed to disk once, after the change at LSN 10 was applied. **From which LSN does the redo phase** of ARIES start? Answer with an LSN number.

| LSN | Transaction | Content |
|---|---|---|
| 10 | T1 | UPDATE P5 |
| 20 | T2 | UPDATE P3 |
| 30 | T1 | COMMIT |
| 40 | T3 | UPDATE P5 |
| 50 | T2 | UPDATE P7 |
| 60 | T3 | COMMIT |`,
          hints: [`Redo starts from the oldest change that may not be on disk.`, `Find the smallest recLSN in the dirty page table.`],
          explain: `Redo starts from the smallest recLSN in the dirty page table, which is 20. Changes before it are already on disk. The change at LSN 10 was included when P5 was flushed, so it does not need to be re-applied. It is easy to answer 10, the start of the log, but that is wrong.`,
        },
        'r13-p4': {
          prompt: `Same log. **How many UPDATE records does the undo phase** of ARIES roll back?

| LSN | Transaction | Content |
|---|---|---|
| 10 | T1 | UPDATE P5 |
| 20 | T2 | UPDATE P3 |
| 30 | T1 | COMMIT |
| 40 | T3 | UPDATE P5 |
| 50 | T2 | UPDATE P7 |
| 60 | T3 | COMMIT |`,
          unit: `records`,
          hints: [`First separate the winners and the losers. A transaction without a COMMIT record is a loser.`, `Undo only the UPDATEs of the losers.`],
          explain: `T1 and T3 have a COMMIT, so they are winners. Only T2 is a loser. T2 has two UPDATEs, at LSN 50 and 20. Undo rolls them back from the end, 50 and then 20, and writes one compensation log record (CLR) for each.`,
        },
        'r13-p5': {
          prompt: `What is the best reason why PostgreSQL crash recovery has **no undo phase**?`,
          choices: [`It does not write uncommitted changes to the WAL`, `Because of MVCC, row versions made by aborted transactions are invisible even if left in place, and VACUUM removes them later`, `A checkpoint erases uncommitted changes from the data files`, `At commit, it writes every changed data page to disk`],
          explain: `PostgreSQL does not overwrite old versions, so there is nothing to roll back. A transaction that did not finish never committed, so the versions it made are visible to nobody. The first choice is wrong. Uncommitted changes are written to the WAL as soon as they happen.`,
        },
      },
      paper: { task: `Three pages each hold one value. The initial values are A = 5 (P1), B = 1 (P2) and C = 7 (P3). A crash happened right after the log below was written.

| LSN | Transaction | Content |
|---|---|---|
| 10 | T1 | UPDATE P1: A from 5 to 6 |
| 20 | T2 | UPDATE P2: B from 1 to 2 |
| 30 | T1 | UPDATE P3: C from 7 to 8 |
| 40 | | CHECKPOINT — active: T1, T2 · dirty pages: P1 (recLSN 10), P2 (recLSN 20), P3 (recLSN 30) |
| 50 | T1 | COMMIT |
| 60 | T3 | UPDATE P1: A from 6 to 9 |
| 70 | T2 | UPDATE P3: C from 8 to 0 |
| 80 | T3 | COMMIT |

Disk state: only P2 was flushed after the checkpoint (pageLSN on disk = 20, B = 2). P1 and P3 were never flushed (the disk has A = 5, C = 7).

Follow ARIES on paper.

1. **Analysis**: separate the winners and the losers. Write the active transaction table and the dirty page table at the crash.
2. **Redo**: from which LSN does it start? For each UPDATE record, write "re-apply / skip" and the reason. Then write A, B and C after redo.
3. **Undo**: which records are rolled back, and in what order? What new log records are written?
4. Write A, B and C after recovery, and explain in one sentence why those values are correct.`, answer: `**1. Analysis** Start from the tables in the checkpoint (LSN 40) and read the log forward.

| Record read | Active transaction table | Dirty page table |
|---|---|---|
| 40 CHECKPOINT | T1, T2 | P1 (10), P2 (20), P3 (30) |
| 50 T1 COMMIT | T2 | unchanged |
| 60 T3 UPDATE P1 | T2, T3 | unchanged (P1 is already there) |
| 70 T2 UPDATE P3 | T2, T3 | unchanged (P3 is already there) |
| 80 T3 COMMIT | T2 | unchanged |

The winners are T1 and T3. The loser is T2.

~~~fig
{ "type": "boxes", "rows": [ { "label": "Log", "cells": [ { "t": "10", "sub": "T1 P1", "c": "ok" }, { "t": "20", "sub": "T2 P2", "c": "bad" }, { "t": "30", "sub": "T1 P3", "c": "ok" }, { "t": "40", "sub": "CKPT", "c": "muted" }, { "t": "50", "sub": "T1 commit", "c": "ok" }, { "t": "60", "sub": "T3 P1", "c": "ok" }, { "t": "70", "sub": "T2 P3", "c": "bad" }, { "t": "80", "sub": "T3 commit", "c": "ok" } ], "note": "Green marks records of winners (T1, T3). Red marks records of the loser (T2)." } ], "caption": "Result of the analysis phase" }
~~~

**2. Redo** It starts from **10**, the smallest recLSN in the dirty page table.

| LSN | Decision | Reason |
|---|---|---|
| 10 (P1) | Re-apply | P1 on disk does not have this change. A = 6 |
| 20 (P2) | Skip | The pageLSN on disk, 20, is greater than or equal to the record LSN, 20. Already applied |
| 30 (P3) | Re-apply | C = 8 |
| 60 (P1) | Re-apply | A = 9 |
| 70 (P3) | Re-apply | This is a change of the loser T2, but redo does not make that distinction. C = 0 |

After redo, A = 9, B = 2 and C = 0. This is exactly the in-memory state right before the crash.

**3. Undo** Roll back the UPDATEs of the loser T2, going backward.

1. Undo LSN 70: C from 0 back to 8. Write a compensation log record (CLR).
2. Undo LSN 20: B from 2 back to 1. Write a CLR.
3. Write a record that says T2 has ended.

**4. Result** A = 9, B = 1 and C = 8. All changes of the committed T1 and T3 remain, and no change of the uncommitted T2 remains. Simplification: real ARIES writes a separate END record after a commit, and it splits a checkpoint into two records, a begin and an end.` },
      cards: [
        { q: `What are the two WAL rules?`, a: `First, before a data page is written to disk, the log record of its change must already be on disk. Second, a commit is complete only after the commit log record is written to disk (write-ahead logging).` },
        { q: `What do steal and no-force mean, and what does each one require from recovery?`, a: `Steal means a page with uncommitted changes may be written to disk. It requires undo. No-force means pages need not be written to disk at commit. It requires redo.` },
        { q: `What are pageLSN and flushedLSN, and when can a page be flushed to disk?`, a: `The pageLSN is the number of the last log record that changed the page. The flushedLSN is the number of the last log record written to disk. A page can be flushed only when pageLSN ≤ flushedLSN.` },
        { q: `What does each of the three phases of ARIES do?`, a: `Analysis: read the log to find the winners, the losers and the dirty pages. Redo: re-apply every change, including those of losers, to restore the state right before the crash. Undo: roll back the changes of the losers from the end, and write compensation log records (CLRs).` },
        { q: `Why does PostgreSQL crash recovery have no undo phase?`, a: `Its WAL is redo-only, and MVCC means old versions are never overwritten. Row versions made by aborted or unfinished transactions are simply invisible. They stay in place until VACUUM removes them later.` },
      ],
    },
    'r14-distributed': {
      read: `
### Why split across several machines
There are two reasons. One is to handle more data and requests than a single machine can take (**scalability**). The other is to keep the service running when one machine dies (**availability**). The cost is also clear. Networks are slow and they break. Things that were easy on one machine, such as joins, transactions and "everyone sees the same value", all become hard.

Most distributed databases have a **shared-nothing** architecture. Each node has its own CPU, memory and disk, and nodes talk only over the network.

### Partitioning: splitting the data
**Partitioning**, also called sharding, spreads rows across several nodes by a partition key.

| Scheme | How it splits | Good | Bad |
|---|---|---|---|
| Hash | Remainder of the key's hash divided by the number of nodes | Spreads evenly. A lookup by one key touches one node | A range query must look at every node |
| Range | One node per key interval | A range query ends on one or two nodes | Easily becomes lopsided |

~~~fig
{ "type": "boxes", "rows": [
  { "label": "Hash (customer_id)", "cells": [ { "t": "Node 0", "sub": "2,581 rows", "c": "accent" }, { "t": "Node 1", "sub": "2,061 rows", "c": "accent" }, { "t": "Node 2", "sub": "2,226 rows", "c": "accent" }, { "t": "Node 3", "sub": "2,132 rows", "c": "accent" } ] },
  { "label": "Range (order year)", "cells": [ { "t": "2023", "sub": "634", "c": "muted", "w": 1.3 }, { "t": "2024", "sub": "2,739 rows", "c": "accent", "w": 4.3 }, { "t": "2025", "sub": "5,627 rows", "c": "warn", "w": 8.9 } ] }
], "caption": "The 9,000 orders of the practice data split in two ways. The range scheme piles up on the latest year." }
~~~

If a query gives the partition key, you only need to look at one node. A query that does not must ask every node and gather the results. If the two tables you join are partitioned by the same key, the join can run inside each node. Otherwise the data has to move over the network.

### Replication: keeping the same data in several places
The most common shape of **replication** is leader and follower. The leader takes the writes and sends the change log to the followers.

- **Synchronous**: the commit finishes only after a follower answers that it received the change. You do not lose committed data if the leader dies. But it is slower, and writes can stall if a follower dies.
- **Asynchronous**: it does not wait. It is fast, but followers fall behind, which is called **replication lag**. If the leader dies, you can lose the last few commits.

### Two-phase commit (2PC)
A transaction that spans several nodes must "commit everywhere or abort everywhere". **Two-phase commit** is run by a coordinator.

1. **Prepare**: the coordinator asks every participant, "Can you commit?" A participant writes that it is prepared into its own log and answers YES. From this moment it can no longer abort on its own.
2. **Commit**: if everyone says YES, the coordinator sends COMMIT. If anyone says NO or does not answer, it sends ABORT.

~~~fig
{ "type": "tree", "caption": "The transaction commits only if every participant answers YES.", "root": { "t": "Coordinator", "sub": "all YES → COMMIT", "color": "accent", "c": [ { "t": "Participant A", "sub": "prepare → YES" }, { "t": "Participant B", "sub": "prepare → YES" }, { "t": "Participant C", "sub": "prepare → YES" } ] } }
~~~

The weakness is **blocking**. If the coordinator dies after a participant answered YES, that participant can neither commit nor abort. It has to wait while holding its locks.

### Consensus and majority
**Consensus** is how nodes agree on who the new leader is after the leader dies, and which values are decided. Paxos and Raft are the best-known algorithms. The key idea is the **majority**. If 3 of 5 nodes agree, the value is decided, so the system still works when 2 nodes die. Two groups can never both hold a majority at the same time, so you never get two leaders.

### CAP, stated precisely
**While** the network is partitioned and the nodes are split into two groups, you must give up either consistency (every node returns the same latest value) or availability (every request gets an answer). When there is no partition, you can have both. The common summary "pick two of three" is not accurate. A network partition is not something you pick. It is something that happens.

### OLTP and OLAP
Distributed OLTP is designed so that a short transaction goes to a single node by one key. It survives failures with replication and consensus. Distributed OLAP shares large scans and joins among many nodes and runs them in parallel. For joins, it reshuffles data between nodes. For hands-on work with partitions inside one server, see [Data engineer track · Partitioning](#/l/e11-partition-matview). For replication, see [DBA track · Backup, replication and high availability](#/l/d06-backup-replication).

> In an interview, answer like this: "Partitioning is for scale, and replication is for availability. A commit across nodes uses 2PC, and leader election uses majority consensus."
`,
      steps: [
        { say: `The PostgreSQL in this app is a single machine, so you cannot see real distribution. Instead, we imitate the same ideas inside one server. First, count how evenly 600 customers split when you divide customer_id by 4 and take the remainder, and how the orders split by year.`, note: `The first result is exactly 150 customers per shard. The second result is 634, 2739 and 5627 rows, piled up on the latest year. With range partitioning, only the node that owns the "currently used" range gets busy.` },
        { say: `Create a table partitioned by hash. A PostgreSQL partition is a table piece inside one server. But the principle of spreading rows by the hash of the key is the same as spreading them over several nodes.` },
        { say: `Insert 9,000 orders and see how many rows went into each piece. tableoid tells you which piece a row really lives in.`, note: `The split is similar: 2581, 2061, 2226 and 2132 rows. It is not exactly equal because customers place different numbers of orders.` },
        { say: `Compare the execution plan of a query that gives the partition key with one that does not.`, note: `The first plan reads only one piece. In a distributed database, this is a query that goes to just one node. In the second plan, all four pieces are under Append. In a distributed database, this is a query that must ask every node and gather the results.` },
        { say: `See what role this server plays in replication. Check whether it is a follower, whether any followers are connected, and what a commit waits for.`, note: `is_follower is false, so this server is a leader that takes writes. There are 0 connected followers. If there were followers and synchronous replication were configured, a commit would wait for the follower's confirmation when synchronous_commit = on.` },
        { say: `In PostgreSQL, the command for the first phase of 2PC is PREPARE TRANSACTION. Check whether you can use it on this server and whether any prepared transaction is waiting for a decision.`, note: `If max_prepared_transactions is 0, you cannot use PREPARE TRANSACTION. The default is 0. A prepared transaction keeps its locks until the coordinator sends COMMIT PREPARED or ROLLBACK PREPARED. If it is forgotten, it is dangerous, so the feature is off by default. This is exactly the "blocking" problem from the text.` },
      ],
      problems: {
        'r14-p1': {
          prompt: `The orders table is split across 4 nodes by the **hash of customer_id**. Which of these queries can be answered by looking at **only one node**?`,
          choices: [`The list of orders of the customer with customer_id 42`, `The total number of orders placed in March 2025`, `The 10 orders with the largest amounts`, `The number of orders with status pending`],
          explain: `When the partition key customer_id is given, you can compute the hash and know the one node that holds that customer's orders. For the other three, the condition has nothing to do with the partition key, so you must ask every node and gather the results. For a date condition to end on one node, you would have to use range partitioning by date.`,
        },
        'r14-p2': {
          prompt: `In a Raft cluster of **5 nodes**, **at least how many nodes** must agree to decide a value?`,
          unit: `nodes`,
          hints: [`You need a majority.`, `The smallest integer greater than half of 5.`],
          explain: `A majority is more than half, so 3 of 5 nodes. That is why the cluster still works when 2 nodes die. If the network splits into 3 and 2 nodes, only the side with 3 can decide a value. So two groups can never decide different values.`,
        },
        'r14-p3': {
          prompt: `In two-phase commit, the coordinator dies **right after** one participant answered **YES** to prepare. In basic 2PC, what does this participant do?`,
          choices: [`It commits on its own, because it answered YES`, `It aborts on its own, because the coordinator is gone`, `It keeps its locks and waits until it learns the decision`, `After a timeout, it automatically decides to commit`],
          explain: `The moment it answered YES, it gave up the right to abort on its own. It cannot commit either, because another participant may have answered NO. So it keeps its locks and waits until it learns the decision. This is the blocking problem of 2PC. "Aborts on its own" is something it could do only before sending YES.`,
        },
        'r14-p4': {
          prompt: `With **asynchronous replication**, the leader dies right after a commit, and a follower becomes the new leader. What can happen?`,
          choices: [`Some of the last transactions committed on the leader are lost`, `No data is lost, because a commit finishes only after the follower confirms`, `Transactions missing on the follower are automatically run again`, `The new leader cannot accept writes until the old leader comes back`],
          explain: `With asynchronous replication, the leader finishes the commit without waiting for the follower. Commits that have not reached the follower yet can disappear together with the leader. The second choice describes synchronous replication. It is a trade-off between fast commits and "committed data is never lost".`,
        },
        'r14-p5': {
          prompt: `Suppose you split orders into four shards by **the remainder of customer_id divided by 4**. Get the shard number (shard) and the number of orders that go into that shard (orders), ordered by shard number.`,
          hints: [`The remainder operator is %: customer_id % 4`, `GROUP BY 1 ORDER BY 1`],
          explain: `Customers split evenly, 150 per shard, but the orders differ by a factor of three, from 1,107 to 3,327. Customers whose customer_id is a multiple of 8 have no orders, so shard 0 is the smallest. Even when the keys spread evenly, the data and the load can still be lopsided. This is called skew, and it is the first thing you check when you design sharding.`,
        },
      },
      paper: { task: `One money transfer spans two nodes. It withdraws from node A and deposits to node B. A coordinator C runs two-phase commit.

Answer on paper.

1. When nothing goes wrong, list the messages and what each node writes to its own log, in time order.
2. In each of the three cases below, does each of A and B commit, abort or wait?
   (a) B answered NO to prepare.
   (b) A and B both answered YES, but C died before it wrote its decision to its log.
   (c) C wrote the COMMIT decision to its own log and sent it only to A, then died.
3. Separate question: a cluster of 5 nodes splits into 3 and 2 nodes because of a network problem. If it uses majority consensus, which side can accept writes? What did the other side give up in CAP?`, answer: `**1. Normal flow**

| Step | Who | What happens |
|---|---|---|
| 1 | C → A, B | C sends PREPARE |
| 2 | A, B | Each writes its change and "prepared" to its log on disk, then answers YES |
| 3 | C | Everyone said YES, so C writes the COMMIT decision to its own log. This moment is the commit point |
| 4 | C → A, B | C sends COMMIT |
| 5 | A, B | Each commits, releases its locks and replies that it is done |

**2. With failures**

| Case | A | B | Reason |
|---|---|---|---|
| (a) B says NO | Abort | Abort | If anyone says NO, C sends ABORT. B already aborted on its own when it answered NO |
| (b) C dies before deciding | Wait | Wait | Both answered YES, so neither can decide alone. When C comes back, it sees no decision in its log and sends ABORT. Then they abort |
| (c) COMMIT sent only to A | Commit | Wait, then commit | The decision is in C's log as COMMIT. When C comes back and sends it to B again, or when B asks A and learns it, B commits |

In (b) and (c), the participants hold their locks while they wait. This is the blocking problem of 2PC.

**3. Majority** Only the side with 3 nodes can accept writes, because the majority of 5 is 3. The side with 2 nodes rejects requests. So it gave up **availability** and kept consistency. If both sides had accepted writes, different values would have been decided and consistency would have broken.` },
      cards: [
        { q: `What are partitioning and replication each for?`, a: `Partitioning (also called sharding) spreads the data so the system can scale. Replication keeps the same data in several places so the system survives failures. Most systems use both together.` },
        { q: `What are the pros and cons of hash and range partitioning?`, a: `Hash spreads evenly, and a lookup by one key ends on one node, but a range query must look at every node. Range is good for range queries, but it easily piles up on one interval, like the latest dates (a hot spot).` },
        { q: `What is the difference between synchronous and asynchronous replication?`, a: `Synchronous replication finishes a commit only after the follower confirms, so it does not lose committed data, but it is slower. Asynchronous replication does not wait, so it is fast, but it has replication lag and can lose the last commits if the leader dies.` },
        { q: `What are the two phases of 2PC, and what is its weakness?`, a: `If every participant answers YES in the prepare phase, the coordinator sends COMMIT in the commit phase (two-phase commit). The weakness is blocking: if the coordinator dies, a participant that answered YES must wait, holding its locks, until it learns the decision.` },
        { q: `What does CAP say, stated precisely?`, a: `While the network is partitioned, you must give up either consistency or availability. When there is no partition, you can have both. So the summary "pick two of three" is not accurate.` },
      ],
    },
} };
