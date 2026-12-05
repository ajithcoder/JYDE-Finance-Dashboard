import { z } from 'zod';

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export const ProgrammeFormSchema = z.object({
  name: z.string().trim().min(1, 'Programme name is required.').max(140, 'Max 140 characters.'),
  description: z.string().trim().max(600, 'Max 600 characters.').optional().default(''),
});

export const ManualTransactionSchema = z.object({
  transactionDate: z.string().regex(ISO_DATE_REGEX, 'Use YYYY-MM-DD date format.'),
  bookingDate: z
    .union([z.string().regex(ISO_DATE_REGEX), z.literal('')])
    .optional(),
  description: z.string().trim().min(1, 'Description is required.').max(400),
  counterparty: z.string().trim().max(180).optional().default(''),
  reference: z.string().trim().max(120).optional().default(''),
  amountInput: z.string().trim().min(1, 'Amount is required.'),
  type: z.enum(['income', 'expense']),
  bankAccountLabel: z.string().trim().max(120).optional().default('Volksbank Germany Girokonto'),
  notes: z.string().trim().max(600).optional().default(''),
});

export const TransactionUpdateSchema = z.object({
  counterparty: z.string().trim().max(180).optional(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(600).optional(),
});

export const InviteUserSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254),
  displayName: z.string().trim().min(1, 'Display name is required.').max(120),
  role: z.enum(['admin', 'finance_manager', 'finance_viewer']),
});

export const SettingsSchema = z.object({
  organisationName: z.string().trim().min(1).max(160),
  financialYearStartMonth: z.number().int().min(1).max(12),
  reportingYear: z.number().int().min(2000).max(2100),
  defaultReportingPeriod: z.enum([
    'current_month',
    'current_quarter',
    'ytd',
    'last_12_months',
  ]),
  datePolicy: z.enum(['transactionDate', 'bookingDate']),
  openingBalanceInput: z.string().trim().optional().default(''),
  openingBalanceDate: z
    .union([z.string().regex(ISO_DATE_REGEX), z.literal('')])
    .optional(),
  csvDelimiterPreference: z.enum(['auto', ';', ',']),
});
