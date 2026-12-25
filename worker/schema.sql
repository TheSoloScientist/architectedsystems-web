-- Architected Systems website: what the forms keep (see the privacy policy, section 7, for how long).
create table if not exists enquiries (
  id            integer primary key,
  ref           text not null unique,
  kind          text not null check (kind in ('meeting', 'callback', 'message', 'pilot')),
  topic         text not null,
  page          text,
  name          text not null,
  email         text,
  phone         text,
  company       text,
  message       text,
  profession    text,
  size          integer,
  callback_when text,
  slot_start    text,
  slot_end      text,
  status        text not null default 'new',   -- meeting: booked | cancelled; others: new | answered
  consent       integer not null check (consent = 1),
  updates       integer not null default 0,     -- agreed to occasional news
  notified      integer not null default 0,     -- the owner's email went
  notified_at   text,                           -- pilot list: when they were told their pilot opened
  cal_uid       text,                           -- meeting: the booking calendar's id, when booked there too
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists one_booking_per_slot on enquiries (slot_start) where kind = 'meeting' and status = 'booked';
create index if not exists enquiries_created on enquiries (created_at);
create index if not exists enquiries_unsent on enquiries (notified) where notified = 0;

-- "Stop marketing contact": only a SHA-256 of the lower-cased address is kept
create table if not exists opt_outs (
  hash       text primary key,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- abuse limit: a salted SHA-256 of the internet address, kept 24 hours
create table if not exists hits (
  ip_hash text not null,
  at      integer not null
);
create index if not exists hits_ip on hits (ip_hash, at);
