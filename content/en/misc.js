export default {
  guide: `
### In one line
You pass each concept through **five steps**: Read, Type along, Solve, On paper, Explain in English. Then you bring it back just when you are about to forget it.

### Where to start
| Where I am now | Where to start |
|---|---|
| I am new to SQL, or the lesson problems feel hard | [Easy problems](#/easy). You solve 36 problems by looking at small tables of 5 to 8 rows |
| I cannot picture how the tables connect | [Schema map](#/schema). Tables, keys and relationships, shown as diagrams and real rows |
| I can write SELECT and JOIN without the docs | Track 0 on Home. For lessons you already know, go straight to "Solve" |
| I never know what to do today | [Plan](#/plan). Pick your goal and your daily time, and you get a day-by-day plan |

Easy problems let you meet the **same patterns** as the lessons on small tables first. Then you solve them again in the lessons with realistic data (9,000 orders).

### Why this order
| Principle | Meaning | In this tool |
|---|---|---|
| Retrieval practice | **Pulling an answer out** builds memory more than re-reading | Solve, On paper, Review |
| Spacing | One hour a day for five days beats five hours in one day | Review intervals: 1, 3, 7, 16, 35 days. Problems, English explanations and concept cards all go in |
| Generation | If you predict the answer before you see it, you remember it longer | "Predict before you run", and try before you open a hint |
| Interleaving | Do not drill one type of problem in a block | The review queue mixes topics |
| Writing by hand | Syntax becomes yours only when there is no autocomplete and no run button | The On paper step is the same as a whiteboard interview |
| Explaining (Feynman) | You know a topic only if you can explain it to someone else | A 60-second explanation in English |

> The most common failure is to read and type along, then feel that you "got it". That feeling is familiarity, not skill. You can only test skill in front of an **empty editor and a blank sheet of paper**.

### A daily routine (90 minutes)
| Time | What to do |
|---|---|
| 10 min | Clear the **Review** queue. What you got wrong yesterday comes first |
| 55 min | **One new lesson**: Read 10 min, Type along 15 min, Solve 30 min |
| 10 min | **On paper**: close the laptop and write by hand |
| 10 min | **English**: explain for 60 seconds, listen to the model answer, then repeat it sentence by sentence 3 times |
| 5 min | Write down what you learned today in one line |

On a day with only 30 minutes, do just Review and the English drill. **Not breaking the chain** matters more than the amount you do in a day.

### How to use the Plan
In [Plan](#/plan), you choose your goal (analyst, engineer, DBA or all) and your daily time. The tool then places the lessons on dates. A theory lesson sits right next to the hands-on lesson it matches. For example, the "B+Tree" theory comes right after the "B-tree index" hands-on lesson.

- "Today's plan" on Home tells you what to do today. Review always comes first.
- If you fall behind, do not feel guilty. Press **"Reschedule from today"**. It lays out the remaining lessons again, starting today.
- Going faster than the plan is fine. But if you only move forward and never clear the review queue, you will fall apart in two weeks.

### What "ultra fast" honestly means
The speed does not come from skipping lessons. It comes from two things.
1. **You pass quickly through what you already know.** Go straight to "Solve" for topics you know. If you pass without hints, a quick skim of Read and Type along is enough.
2. **You spend more time on what you do not know.** The review queue brings back wrong problems and English explanations where you got stuck.

### The 10-week roadmap
| Week | SQL Dojo | CMU 15-445 to follow along |
|---|---|---|
| Prep (2 to 4 days) | 36 Easy problems + Schema map | L01 Relational Model |
| 1 | Foundations | L01 Relational Model, L02 Modern SQL |
| 2–3 | Data analyst | L11 Sorting and Aggregation |
| 4–5 | Data engineer | L03–L06 Storage |
| 6–7 | Performance and indexes | L07–L09 Hash tables and indexes, L12–L16 Joins, execution and optimization |
| 8–9 | DBA: transactions and operations | L04 Buffer pool, L17–L22 Concurrency, logging and recovery |
| 10 | Full review + mock interview in English | L23–L24 Distributed databases |

### The Internals track: theory inside the tool
Track 5, "Internals", has 14 lessons that condense the core of CMU 15-445. The topics are relational algebra, pages and slots, row storage and column storage, the buffer pool, hash tables, the B+Tree, external sorting, join cost, execution models, the optimizer, serializability, 2PL and OCC, WAL and ARIES, and distributed databases.

Unlike the other tracks, it focuses on **problems you solve by hand** more than on problems that use SQL. You insert keys into a B+Tree. You calculate the I/O count of a join. You draw the precedence graph of a schedule. Then you observe the same thing in PostgreSQL. Each lesson adds **5 concept cards** to the review queue.

It does not replace the full course (proofs and programming projects). Use this track to build the frame. For topics you want to study more deeply, go to CMU Study Lab and the lecture videos.

### The Lab: run an algorithm one step at a time
The [Lab](#/lab) has seven simulators for the algorithms in the Internals lessons: B+Tree insert and split, buffer pool replacement, external sort, hashing, serializability of a schedule, ARIES recovery, and join costs. Each step redraws the picture and marks the line of pseudocode that is running. There are no proofs here. You watch **how an implementation moves**.

1. Turn on "Predict the next step first", and say what will happen before you go on.
2. Change the values and run it again. Find out for yourself when a node splits, or how many passes more buffer pages save.
3. Hide the screen, trace the same input on paper, then explain it in English.

The PostgreSQL inside the browser has only one connection, so it cannot show lock waits or deadlocks. In the Mac app, the [two-session console](#/twin) starts a real PostgreSQL in Docker and attaches sessions A and B side by side. You watch one session stop while it waits for a lock, and one side get cancelled by a deadlock, inside the app. It needs Docker Desktop.

### Switching between Korean and English
Press the **한/EN** button at the top right (or ⌥L) to switch the lesson text, problems, hints, explanations, concept cards and the labels on the screen to English. The SQL, the answers and your progress stay the same. Understand a lesson in Korean first, then read the same screen again in English, and you can take the expressions straight into your own explanations.

### How to connect theory and practice
CMU 15-445 teaches **how a database works inside**. SQL Dojo lets you **see that behavior yourself in PostgreSQL**. After you watch one lecture, run the experiment in the matching lesson in the same week. The "Theory: CMU 15-445 L08" label under a lesson title shows the pair.

| What you learn in the CMU lecture | What you check with your own eyes in Dojo |
|---|---|
| Pages and tuples (L03–L06) | DBA track: use pageinspect to see tuple versions inside a page |
| B+Tree (L08–L09) | Performance track: create an index and watch the execution plan change |
| Join algorithms (L12) | Performance track: change the settings and compare Nested Loop, Hash and Merge |
| Optimizer and statistics (L15–L16) | Performance track: compare estimated rows with actual rows |
| MVCC (L20) | DBA track: xmin, xmax and VACUUM |
| WAL and recovery (L21–L22) | DBA track: watch the LSN move |

### Building the power to explain in English
The goal is not fluent conversation. The goal is to **explain these topics precisely**. You need about 300 terms and about 20 sentence frames. The range is narrow, so training is enough to get there.

1. Summarize the key points in Korean for 30 seconds.
2. Fit them into the sentence frames and speak in English for 60 seconds. **Keep going to the end, even if you make mistakes.**
3. Listen to the model answer.
4. Listen to one sentence at a time and repeat it right away (shadowing). Do this 3 times.
5. The next day, say it again without looking at anything. The review queue brings it back for you.

- **Short sentences.** One idea per sentence. Because, so, but and for example are enough.
- **Record yourself and listen.** Where you get stuck is where the concept is still unclear.
- **Read error messages aloud.** PostgreSQL error messages are free English textbooks.

### What level you reach if you master everything
The standard for "mastery": you solve every problem **without hints**, your review interval passes 35 days, and you can explain the topic of every lesson in English for 60 seconds without getting stuck.

| Area | Level you reach | What is still missing |
|---|---|---|
| Writing SQL | You can reliably pass easy to medium SQL interviews for analyst and engineer jobs. You use window functions, cohorts, funnels and deduplication without the docs | Speed on a schema you have never seen. Only more problems will build it |
| Data analyst | In SQL alone, you go past junior level to the patterns that people with 2 to 3 years of experience use | Statistics, visualization, and the skill of defining business questions |
| Data engineer | You can design modeling (normalization, star schema, SCD2), idempotent loads and data quality tests in SQL | Python, orchestration, and hands-on work with cloud warehouses |
| DBA | You can answer the concept questions in a junior PostgreSQL DBA interview (MVCC, locks, WAL, indexes, execution plans), and you can diagnose a slow query | Real operations experience. No tool can replace time spent living through incidents |
| Database internals | You can explain the core concepts of an undergraduate database course with diagrams and numbers (B+Tree splits, join cost, serializability, ARIES) | Experience of building one yourself, and paper-level depth |
| English | You can explain the topics in this range with the correct terms | Impromptu Q&A. It only improves when you talk with people |

In one line: this takes you to a level where you can **talk about SQL and database concepts in the same words as working professionals**. It does not make you "senior". A senior engineer adds several years of real incidents and real decisions to this.

### What this tool does not cover
SQL and database concepts are the **base** for all three jobs, but they are not everything.

| Goal | What else you need |
|---|---|
| Data analyst | Basic statistics, visualization and BI tools, Python (pandas), and experience with real business questions |
| Data engineer | Python, dbt, workflow tools (Airflow and others), cloud warehouses (Snowflake and BigQuery have different syntax and cost models), and streaming |
| DBA | **Running real servers**: backup and restore drills, replication setup, version upgrades and incident response. The terminal exercises in this tool are a first step |

### What to read next
- [PostgreSQL official documentation](https://www.postgresql.org/docs/current/) is the most accurate primary source. Start with the Tutorial, "Performance Tips" and "Concurrency Control".
- [Use The Index, Luke](https://use-the-index-luke.com/) explains indexes and performance at a developer's level.
- [PostgreSQL Internals (Egor Rogov)](https://postgrespro.com/community/books/internals) covers the internals of MVCC, buffers, WAL, locks and indexes. It is a free PDF.
- [pgexercises.com](https://pgexercises.com/) has more SQL practice problems.
- [explain.dalibo.com](https://explain.dalibo.com/) shows execution plans as diagrams.
- Books: "Designing Data-Intensive Applications" (Kleppmann) gives the big picture of data systems. "The Data Warehouse Toolkit" (Kimball) is the original text on dimensional modeling.
`,
  tableNotes: {
    customers: '600 customers. Customers whose customer_id is a multiple of 8 have no orders. email is NULL for some rows.',
    orders: '9,000 orders. status: completed / cancelled / refunded / pending.',
    order_items: 'Order line items. Revenue = quantity × unit_price × (1 − discount_pct).',
    payments: 'Payments. They exist only for completed and refunded orders. Some orders have two payments (split payment).',
    products: '36 products. Products 35 and 36 were never sold.',
    categories: 'Product categories. parent_id makes a 3-level hierarchy.',
    employees: '22 employees. manager_id forms the org chart.',
    events: 'About 90,000 behavior log rows from 2025. view → add_to_cart → checkout → purchase.',
    api_logs: '3,000 API log rows with a JSONB payload.',
    raw_orders_feed: '20 rows of dirty source data from an external system. Every column is text.',
    dim_customer: 'SCD Type 2 customer dimension (keeps history).',
    stg_customer_changes: 'Changes to apply to dim_customer.',
    accounts: '4 accounts. Used for transaction practice.',
  },
};
