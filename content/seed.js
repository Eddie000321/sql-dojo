// 실습 데이터베이스 "Hanbit Mart" — 가상의 온라인 쇼핑몰.
// 모든 값은 해시 기반 의사난수로 만들어 실행할 때마다 똑같이 재현됩니다.
// 각 원소는 한 문장입니다(브라우저 엔진과 Node 검증기가 같은 배열을 씁니다).

export const SEED_VERSION = 1;

export const SEED = [
  // 재현 가능한 [0,1) 난수: 같은 (i, salt)는 항상 같은 값
  `create function rnd(i bigint, salt int) returns double precision
   language sql immutable as
   $$ select (hashint8(i * 1000003 + salt) & 2147483647) / 2147483648.0 $$`,

  // ── 상품 카테고리 (계층 구조: 재귀 CTE 연습용) ─────────────────────────────
  `create table categories (
     category_id int primary key,
     name        text not null unique,
     parent_id   int references categories(category_id)
   )`,
  `insert into categories values
     (1,'Electronics',null),(2,'Home',null),(3,'Sports',null),
     (4,'Laptops',1),(5,'Phones',1),(6,'Audio',1),
     (7,'Kitchen',2),(8,'Furniture',2),
     (9,'Fitness',3),(10,'Outdoor',3),
     (11,'Headphones',6),(12,'Speakers',6)`,

  // ── 상품 ────────────────────────────────────────────────────────────────
  `create table products (
     product_id  int primary key,
     name        text not null,
     category_id int not null references categories(category_id),
     price       numeric(10,2) not null check (price > 0),
     cost        numeric(10,2) not null check (cost >= 0),
     is_active   boolean not null default true,
     launched_on date not null
   )`,
  `insert into products values
     (1,'AeroBook 13',4,1199.00,840.00,true,'2023-03-01'),
     (2,'AeroBook 15 Pro',4,1899.00,1380.00,true,'2023-09-15'),
     (3,'StudyBook SE',4,649.00,500.00,true,'2024-02-01'),
     (4,'WorkStation X',4,2499.00,1900.00,true,'2024-06-10'),
     (5,'Nova S',5,799.00,520.00,true,'2023-04-20'),
     (6,'Nova S Max',5,1099.00,730.00,true,'2023-10-05'),
     (7,'Pebble Mini',5,399.00,270.00,true,'2024-01-15'),
     (8,'Nova Fold',5,1699.00,1250.00,true,'2024-08-01'),
     (9,'QuietBuds',11,149.00,60.00,true,'2023-02-10'),
     (10,'QuietBuds Pro',11,249.00,95.00,true,'2023-11-01'),
     (11,'Studio Over-Ear',11,329.00,140.00,true,'2024-03-12'),
     (12,'Kids Headset',11,39.00,15.00,false,'2023-01-05'),
     (13,'BoomBox Go',12,89.00,38.00,true,'2023-05-18'),
     (14,'Room Speaker',12,199.00,90.00,true,'2023-12-01'),
     (15,'Soundbar 300',12,279.00,150.00,true,'2024-05-05'),
     (16,'Vinyl Player',6,159.00,85.00,true,'2024-04-01'),
     (17,'Drip Coffee Maker',7,79.00,35.00,true,'2023-01-20'),
     (18,'Espresso Machine',7,449.00,260.00,true,'2023-07-07'),
     (19,'Air Fryer',7,129.00,60.00,true,'2023-06-01'),
     (20,'Chef Knife',7,59.00,18.00,true,'2023-02-14'),
     (21,'Cast Iron Pan',7,45.00,16.00,true,'2023-03-22'),
     (22,'Rice Cooker',7,99.00,44.00,true,'2023-08-30'),
     (23,'Standing Desk',8,499.00,290.00,true,'2023-04-04'),
     (24,'Ergo Chair',8,349.00,180.00,true,'2023-05-25'),
     (25,'Bookshelf',8,119.00,55.00,true,'2023-09-09'),
     (26,'Desk Lamp',8,35.00,11.00,true,'2023-01-12'),
     (27,'Yoga Mat',9,29.00,8.00,true,'2023-01-03'),
     (28,'Dumbbell Set',9,119.00,62.00,true,'2023-06-16'),
     (29,'Smart Scale',9,49.00,20.00,true,'2024-01-08'),
     (30,'Resistance Bands',9,19.00,4.00,true,'2023-02-02'),
     (31,'Trail Tent',10,259.00,130.00,true,'2023-04-15'),
     (32,'Sleeping Bag',10,89.00,40.00,true,'2023-04-15'),
     (33,'Camp Stove',10,69.00,30.00,true,'2023-05-01'),
     (34,'Hiking Backpack',10,139.00,60.00,true,'2023-07-20'),
     (35,'Kayak',10,899.00,520.00,true,'2025-12-01'),
     (36,'Smart Mirror',9,1299.00,800.00,false,'2025-10-10')`,

  // ── 직원 (조직도: self join · 윈도우 함수 · 재귀 CTE) ────────────────────────
  `create table employees (
     emp_id     int primary key,
     name       text not null,
     dept       text not null,
     title      text not null,
     manager_id int references employees(emp_id),
     salary     numeric(10,2) not null,
     hire_date  date not null
   )`,
  `insert into employees values
     (1,'Grace Han','Executive','CEO',null,250000,'2018-01-15'),
     (2,'Alan Park','Engineering','VP Engineering',1,190000,'2018-06-01'),
     (3,'Maria Lopez','Sales','VP Sales',1,180000,'2019-02-11'),
     (4,'David Kim','Data','Head of Data',1,175000,'2019-09-01'),
     (5,'Priya Nair','Engineering','Engineering Manager',2,150000,'2020-03-16'),
     (6,'Tom Becker','Engineering','Engineering Manager',2,150000,'2020-08-03'),
     (7,'Yuna Seo','Engineering','Senior Engineer',5,135000,'2021-01-11'),
     (8,'Omar Farouk','Engineering','Engineer',5,110000,'2022-05-23'),
     (9,'Lena Fischer','Engineering','Engineer',5,110000,'2023-02-06'),
     (10,'Jin Wu','Engineering','Senior Engineer',6,138000,'2020-11-30'),
     (11,'Sara Cohen','Engineering','Engineer',6,104000,'2024-04-15'),
     (12,'Hyun Woo Lim','Data','Analytics Manager',4,140000,'2020-10-05'),
     (13,'Emily Chen','Data','Senior Data Analyst',12,118000,'2021-07-19'),
     (14,'Ravi Patel','Data','Data Analyst',12,92000,'2023-03-27'),
     (15,'Nora Jensen','Data','Data Engineer',4,128000,'2021-11-08'),
     (16,'Kenji Mori','Data','Data Engineer',4,128000,'2022-09-12'),
     (17,'Carlos Ruiz','Sales','Sales Manager',3,125000,'2020-04-20'),
     (18,'Aiko Tanaka','Sales','Account Executive',17,88000,'2022-01-10'),
     (19,'Ben Wright','Sales','Account Executive',17,88000,'2023-06-05'),
     (20,'Zoe Martin','Sales','Account Executive',17,95000,'2021-09-13'),
     (21,'Ivy Brooks','Marketing','Marketing Lead',1,115000,'2022-03-01'),
     (22,'Paul Dubois','Marketing','Content Specialist',21,72000,'2024-09-02')`,

  // ── 고객 600명 (id가 클수록 늦게 가입; 8의 배수 id는 주문이 없음) ─────────────
  `create table customers (
     customer_id int primary key,
     name        text not null,
     email       text unique,
     country     text not null,
     city        text not null,
     segment     text not null check (segment in ('consumer','business')),
     signup_date date not null,
     referred_by int references customers(customer_id)
   )`,
  `insert into customers
   select i, fn || ' ' || ln,
          case when i % 17 = 0 then null else lower(fn) || '.' || lower(ln) || i || '@example.com' end,
          country,
          case country
            when 'KR' then (array['Seoul','Seoul','Busan','Incheon'])[1 + floor(rnd(i,6) * 4)::int]
            when 'US' then (array['New York','Seattle','Austin'])[1 + floor(rnd(i,6) * 3)::int]
            when 'CA' then (array['Toronto','Toronto','Vancouver','Montreal'])[1 + floor(rnd(i,6) * 4)::int]
            when 'JP' then (array['Tokyo','Osaka'])[1 + floor(rnd(i,6) * 2)::int]
            else (array['Berlin','Munich'])[1 + floor(rnd(i,6) * 2)::int]
          end,
          case when rnd(i,7) < 0.2 then 'business' else 'consumer' end,
          date '2023-06-01' + ((i - 1) * 880 / 600) + floor(rnd(i,4) * 3)::int,
          case when i > 50 and rnd(i,8) < 0.25 then 1 + floor(rnd(i,9) * (i - 1))::int end
   from (
     select i,
       (array['Minjun','Seoyeon','Jiho','Hana','Daniel','Emma','Liam','Olivia','Noah','Yuki',
              'Haruto','Sakura','Lukas','Mia','Ethan','Chloe','Jisoo','Taeyang','Sofia','Lucas'])[1 + floor(rnd(i,1) * 20)::int] as fn,
       (array['Kim','Lee','Park','Choi','Jung','Smith','Brown','Wilson','Martin','Tanaka',
              'Sato','Suzuki','Mueller','Schmidt','Roy','Tremblay','Kang','Yoon','Garcia','Nguyen'])[1 + floor(rnd(i,2) * 20)::int] as ln,
       case when rnd(i,3) < 0.40 then 'KR' when rnd(i,3) < 0.65 then 'US' when rnd(i,3) < 0.80 then 'CA'
            when rnd(i,3) < 0.92 then 'JP' else 'DE' end as country
     from generate_series(1, 600) i
   ) s`,

  // ── 주문 9,000건 (order_id는 시간순) ───────────────────────────────────────
  `create table orders (
     order_id     int primary key,
     customer_id  int not null references customers(customer_id),
     order_ts     timestamp not null,
     status       text not null check (status in ('completed','cancelled','refunded','pending')),
     channel      text not null check (channel in ('web','app','store')),
     coupon_code  text,
     shipping_fee numeric(6,2) not null default 0
   )`,
  `insert into orders
   select row_number() over (order by ts, g), customer_id, ts,
          case when ts >= timestamp '2025-12-20' and rnd(g,14) > 0.5 then 'pending'
               when rnd(g,14) < 0.86 then 'completed'
               when rnd(g,14) < 0.94 then 'cancelled'
               else 'refunded' end,
          case when rnd(g,15) < 0.50 then 'web' when rnd(g,15) < 0.85 then 'app' else 'store' end,
          case when rnd(g,16) < 0.72 then null when rnd(g,16) < 0.84 then 'WELCOME10'
               when rnd(g,16) < 0.94 then 'SUMMER15' else 'VIP20' end,
          case when rnd(g,17) < 0.40 then 0 when rnd(g,17) < 0.80 then 3.00 else 5.00 end
   from (
     select g, c.customer_id,
            c.signup_date + floor((date '2025-12-31' - c.signup_date) * rnd(g,12))::int * interval '1 day'
              + (8 * 3600 + floor(rnd(g,13) * 15 * 3600)) * interval '1 second' as ts
     from generate_series(1, 9000) g
     cross join lateral (select 1 + floor(600 * power(rnd(g,11), 1.8))::int as cid) p
     join customers c on c.customer_id = case when p.cid % 8 = 0 then p.cid - 1 else p.cid end
   ) s`,

  // ── 주문 상세 (한 주문에 1~4개 라인; 35·36번 상품은 팔린 적 없음) ──────────────
  `create table order_items (
     order_id     int not null references orders(order_id),
     line_no      int not null,
     product_id   int not null references products(product_id),
     quantity     int not null check (quantity > 0),
     unit_price   numeric(10,2) not null,
     discount_pct numeric(4,2) not null default 0 check (discount_pct >= 0 and discount_pct < 1),
     primary key (order_id, line_no)
   )`,
  `insert into order_items
   select o.order_id, l.line_no, p.product_id,
          1 + floor(power(rnd(o.order_id * 10 + l.line_no, 32), 2.5) * 5)::int,
          p.price,
          case o.coupon_code when 'WELCOME10' then 0.10 when 'SUMMER15' then 0.15 when 'VIP20' then 0.20 else 0 end
   from orders o
   cross join lateral generate_series(1, 1 + floor(rnd(o.order_id, 31) * 3.4)::int) as l(line_no)
   join products p
     on p.product_id = 1 + (floor(power(rnd(o.order_id * 10 + l.line_no, 33), 1.5) * 34)::int * 7) % 34`,

  // ── 결제 (완료·환불 주문만; 약 7%는 2회 분할 결제 → 조인 fan-out 함정) ─────────
  `create table payments (
     payment_id int primary key,
     order_id   int not null references orders(order_id),
     paid_at    timestamp not null,
     method     text not null check (method in ('card','bank_transfer','wallet')),
     amount     numeric(12,2) not null,
     status     text not null check (status in ('captured','refunded'))
   )`,
  `insert into payments
   select row_number() over (order by paid_at, order_id, part), order_id, paid_at, method, amount, pstatus
   from (
     select o.order_id, part,
            o.order_ts + (part * 5 + floor(rnd(o.order_id, 41) * 20)) * interval '1 minute' as paid_at,
            (array['card','card','card','wallet','bank_transfer'])[1 + floor(rnd(o.order_id * 3 + part, 42) * 5)::int] as method,
            case when x.n_parts = 1 then x.tot
                 when part = 1 then round(x.tot / 2, 2)
                 else x.tot - round(x.tot / 2, 2) end as amount,
            case o.status when 'refunded' then 'refunded' else 'captured' end as pstatus
     from orders o
     join (select order_id, round(sum(quantity * unit_price * (1 - discount_pct)), 2) as items_total
           from order_items group by order_id) t using (order_id)
     cross join lateral (select t.items_total + o.shipping_fee as tot,
                                case when rnd(o.order_id, 43) < 0.07 then 2 else 1 end as n_parts) x
     cross join lateral generate_series(1, x.n_parts) as part
     where o.status in ('completed','refunded')
   ) s`,

  // ── 행동 로그 (2025년; 퍼널·세션·리텐션 + 인덱스 실험용 대형 테이블) ───────────
  `create table events (
     event_id   bigint primary key,
     user_id    int not null references customers(customer_id),
     event_time timestamp not null,
     event_type text not null check (event_type in ('view','add_to_cart','checkout','purchase')),
     product_id int references products(product_id),
     device     text not null
   )`,
  `insert into events
   select row_number() over (order by event_time, visit_id, step), user_id, event_time, etype, product_id, device
   from (
     select v.visit_id, s.step, v.user_id,
            v.started_at + (s.step - 1) * v.gap_s * interval '1 second' as event_time,
            s.etype, v.product_id, v.device
     from (
       select w.*, w.base_depth + case w.device when 'desktop' then 0.06 else 0 end as depth
       from (
         select g as visit_id,
                1 + floor(600 * power(rnd(g,21), 1.7))::int as user_id,
                timestamp '2025-01-01' + floor(rnd(g,22) * 365 * 86400) * interval '1 second' as started_at,
                1 + floor(rnd(g,23) * 34)::int as product_id,
                rnd(g,24) as base_depth,
                rnd(g,25) as second_view,
                30 + floor(rnd(g,26) * 150)::int as gap_s,
                (array['ios','android','desktop','desktop'])[1 + floor(rnd(g,27) * 4)::int] as device
         from generate_series(1, 40000) g
       ) w
     ) v
     cross join (values (1,'view'),(2,'view'),(3,'add_to_cart'),(4,'checkout'),(5,'purchase')) as s(step, etype)
     where s.step = 1
        or (s.step = 2 and v.second_view > 0.5)
        or (s.step = 3 and v.depth > 0.55)
        or (s.step = 4 and v.depth > 0.78)
        or (s.step = 5 and v.depth > 0.88)
   ) e`,

  // ── API 로그 (JSONB 연습) ────────────────────────────────────────────────
  `create table api_logs (
     log_id      int primary key,
     received_at timestamp not null,
     payload     jsonb not null
   )`,
  `insert into api_logs
   select g,
          timestamp '2025-11-01' + floor(rnd(g,51) * 30 * 86400) * interval '1 second',
          jsonb_strip_nulls(jsonb_build_object(
            'user_id', 1 + floor(rnd(g,52) * 600)::int,
            'action', (array['search','view','view','purchase','refund'])[1 + floor(rnd(g,53) * 5)::int],
            'device', jsonb_build_object(
                        'os', (array['ios','android','web'])[1 + floor(rnd(g,54) * 3)::int],
                        'app_version', '3.' || floor(rnd(g,55) * 9)::int),
            'items', (select jsonb_agg(jsonb_build_object(
                                'sku', 'P-' || (1 + floor(rnd(g * 10 + k, 56) * 34)::int),
                                'qty', 1 + floor(rnd(g * 10 + k, 57) * 3)::int) order by k)
                      from generate_series(1, 1 + floor(rnd(g,58) * 3)::int) k),
            'utm', case when rnd(g,59) < 0.4 then jsonb_build_object(
                        'source', (array['google','instagram','newsletter'])[1 + floor(rnd(g,60) * 3)::int]) end
          ))
   from generate_series(1, 3000) g`,

  // ── 외부에서 들어온 더러운 원천 데이터 (정제 연습) ─────────────────────────────
  `create table raw_orders_feed (
     raw_id           int primary key,
     order_ref        text,
     customer_email   text,
     amount_text      text,
     order_date_text  text,
     country_text     text,
     loaded_at        timestamp not null
   )`,
  `insert into raw_orders_feed values
     (1,'A-1001','minjun.kim@example.com','120.50','2025-11-01','KR','2025-11-02 01:00'),
     (2,'A-1002','  Emma.Brown@Example.com ','$35.00','2025-11-01','US','2025-11-02 01:00'),
     (3,'A-1003','liam.smith@example.com','1,200.00','2025/11/02','usa','2025-11-03 01:00'),
     (4,'A-1001','minjun.kim@example.com','120.50','2025-11-01','KR','2025-11-03 01:00'),
     (5,'A-1004','SAKURA.SATO@EXAMPLE.COM','89','2025-11-03',' jp ','2025-11-04 01:00'),
     (6,'A-1005',null,'45.90','2025-11-03','KR','2025-11-04 01:00'),
     (7,'A-1006','noah.wilson@example.com','N/A','2025-11-04','US','2025-11-05 01:00'),
     (8,'A-1007','mia.schmidt@example.com','210.00','not a date','DE','2025-11-05 01:00'),
     (9,'A-1008','jiho.lee@example.com','','2025-11-05','South Korea','2025-11-06 01:00'),
     (10,'A-1002','emma.brown@example.com','40.00','2025-11-01','US','2025-11-06 01:00'),
     (11,'A-1009','chloe.roy@example.com','75.25','2025-11-06','CA','2025-11-07 01:00'),
     (12,'a-1010','lucas.garcia@example.com',' 18.00 ','2025-11-06','U.S.','2025-11-07 01:00'),
     (13,'A-1011','hana.choi@example.com','-15.00','2025-11-07','KR','2025-11-08 01:00'),
     (14,'A-1012','ethan.martin@example.com','300','2025-13-01','CA','2025-11-08 01:00'),
     (15,null,'yuki.tanaka@example.com','52.00','2025-11-08','JP','2025-11-09 01:00'),
     (16,'A-1013','olivia.nguyen@example.com','€64.00','2025-11-08','de','2025-11-09 01:00'),
     (17,'A-1014','daniel.park@example.com','99.99','2025-11-09','Korea','2025-11-10 01:00'),
     (18,'A-1014','daniel.park@example.com','99.99','2025-11-09','Korea','2025-11-10 01:00'),
     (19,'A-1015','sofia.mueller@example.com','1,050.75','2025-11-10','DE','2025-11-11 01:00'),
     (20,'A-1016','taeyang.yoon@example.com','0','2025-11-10','KR','2025-11-11 01:00')`,

  // ── SCD Type 2 연습용 차원 테이블과 변경분 ────────────────────────────────────
  `create table dim_customer (
     customer_sk int generated always as identity primary key,
     customer_id int not null,
     city        text not null,
     segment     text not null,
     valid_from  date not null,
     valid_to    date not null default date '9999-12-31',
     is_current  boolean not null default true
   )`,
  `insert into dim_customer (customer_id, city, segment, valid_from, valid_to, is_current) values
     (101,'Seoul','consumer','2024-01-10','2025-03-01',false),
     (101,'Busan','consumer','2025-03-01','9999-12-31',true),
     (102,'Toronto','business','2024-02-05','9999-12-31',true),
     (103,'Tokyo','consumer','2024-06-20','9999-12-31',true),
     (104,'Berlin','consumer','2024-09-01','9999-12-31',true)`,
  `create table stg_customer_changes (
     customer_id int primary key,
     city        text not null,
     segment     text not null,
     changed_on  date not null
   )`,
  `insert into stg_customer_changes values
     (102,'Vancouver','business','2025-11-15'),
     (103,'Tokyo','business','2025-11-15'),
     (104,'Berlin','consumer','2025-11-15'),
     (105,'Seattle','consumer','2025-11-15')`,

  // ── 계좌 (트랜잭션 연습) ───────────────────────────────────────────────────
  `create table accounts (
     account_id int primary key,
     owner      text not null,
     balance    numeric(12,2) not null check (balance >= 0)
   )`,
  `insert into accounts values (1,'Alice',1000),(2,'Bob',500),(3,'Carol',0),(4,'Dave',250)`,

  `drop function rnd(bigint, int)`,
  `analyze`,
];

// 스키마 한 줄 요약 (학습 화면의 스키마 패널과 안내문에서 사용)
export const TABLE_NOTES = {
  customers: '고객 600명. customer_id가 8의 배수인 고객은 주문이 없음. email은 일부 NULL.',
  orders: '주문 9,000건. status: completed / cancelled / refunded / pending.',
  order_items: '주문 상세. 매출 = quantity × unit_price × (1 − discount_pct).',
  payments: '결제. 완료·환불 주문에만 있고, 일부 주문은 2건으로 분할 결제.',
  products: '상품 36개. 35·36번은 한 번도 팔리지 않음.',
  categories: '상품 카테고리. parent_id로 3단계 계층.',
  employees: '직원 22명. manager_id로 조직도.',
  events: '2025년 행동 로그 약 9만 건. view → add_to_cart → checkout → purchase.',
  api_logs: 'JSONB payload를 가진 API 로그 3,000건.',
  raw_orders_feed: '외부에서 들어온 더러운 원천 데이터 20행. 전부 text.',
  dim_customer: 'SCD Type 2 고객 차원 (이력 보존).',
  stg_customer_changes: 'dim_customer에 반영할 변경분.',
  accounts: '계좌 4개. 트랜잭션 연습용.',
};
