-- Job sheets and invoices for the FX Detailing enquiries CRM.
-- Run this once in the Supabase SQL editor before using the workshop screens.
-- FX Detailing LTD is not VAT registered. Invoices store totals with no VAT.
-- The CRM functions use the service key and do not expose these tables to the browser.

create table if not exists public.workshop_settings (
  id integer primary key default 1 check (id = 1),
  company_number text,
  bank_name text,
  bank_account_name text,
  bank_sort_code text,
  bank_account_number text,
  bank_address text,
  iban text,
  swift text,
  payment_terms text not null default 'Payment is due by the due date shown on this invoice.',
  invoice_descriptions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.workshop_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.document_counters (
  kind text not null,
  year integer not null,
  last_number integer not null default 0,
  primary key (kind, year)
);

create table if not exists public.job_sheets (
  id uuid primary key default gen_random_uuid(),
  enquiry_id text not null,
  reference text not null unique,
  status text not null default 'Draft' check (status in ('Draft', 'In Progress', 'Completed', 'Locked')),
  enquiry_date date,
  booking_at timestamptz,
  drop_off_at timestamptz,
  collection_at timestamptz,
  technician text,
  mileage_in integer,
  mileage_out integer,
  courtesy_car boolean not null default false,
  inspection_notes text,
  checklist jsonb not null default '[]'::jsonb,
  work_notes text,
  extras jsonb not null default '[]'::jsonb,
  customer_name text,
  customer_phone text,
  customer_email text,
  customer_address text,
  vehicle text,
  registration text,
  service text,
  technician_signoff text,
  customer_signoff text,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_sheets_enquiry_id_idx on public.job_sheets (enquiry_id);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  enquiry_id text not null,
  job_sheet_id uuid references public.job_sheets (id),
  reference text not null unique,
  status text not null default 'Draft' check (status in ('Draft', 'Issued', 'Paid', 'Void')),
  issue_date date,
  due_date date,
  deposit_paid numeric(12, 2) not null default 0,
  line_items jsonb not null default '[]'::jsonb,
  subtotal numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  payment_method text,
  payment_reference text,
  customer_name text,
  customer_phone text,
  customer_email text,
  customer_address text,
  vehicle text,
  registration text,
  service text,
  billing_snapshot jsonb,
  issued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists invoices_enquiry_id_idx on public.invoices (enquiry_id);

alter table public.invoices add column if not exists deposit_paid numeric(12, 2) not null default 0;

alter table public.workshop_settings add column if not exists invoice_descriptions jsonb not null default '[]'::jsonb;

alter table public.workshop_settings enable row level security;
alter table public.document_counters enable row level security;
alter table public.job_sheets enable row level security;
alter table public.invoices enable row level security;
