import { z } from "zod";
import { fromCentavos, sumCentavos, toCentavos } from "@/lib/money";

/** Largest amount a single line accepts: ₱10,000,000,000.00. */
const MAX_LINE_CENTAVOS = 10_000_000_000 * 100;

/**
 * A money input. The field holds the user's text ("12,500.5"); the schema validates it and outputs
 * the canonical API string ("12500.50"). Empty means zero. No float ever touches the value.
 */
const amount = z
  .string()
  .transform((v) => v.replace(/[,\s₱]/g, ""))
  .pipe(
    z
      .string()
      .regex(/^(\d+(\.\d{0,2})?)?$/, "Enter an amount with up to 2 decimals")
      .transform((v) => (v === "" ? 0 : toCentavos(v.endsWith(".") ? v.slice(0, -1) : v)))
      .refine((c) => c <= MAX_LINE_CENTAVOS, "Amount too large")
      .transform(fromCentavos),
  );

const isPositive = (m: string) => toCentavos(m) > 0;

export const journalLineSchema = z
  .object({
    accountCode: z.string().min(1, "Select an account"),
    department: z.string().min(1, "Required"),
    debit: amount,
    credit: amount,
    remarks: z.string().max(120, "Max 120 characters"),
  })
  .refine((l) => isPositive(l.debit) !== isPositive(l.credit), { message: "Enter either a debit or a credit", path: ["debit"] });

export const journalEntrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select a date"),
  journalType: z.string().min(1, "Select a type"),
  referenceNo: z.string().trim().min(1, "Reference no. is required").max(30, "Max 30 characters"),
  description: z.string().trim().min(5, "Enter a description (min. 5 characters)").max(255, "Max 255 characters"),
  department: z.string().min(1, "Select a department"),
  projectCode: z.string(),
  lines: z.array(journalLineSchema).min(2, "A journal entry needs at least two lines"),
});

/**
 * Posting rule: total debits = total credits (compared in centavos) and greater than zero.
 * Drafts may be saved unbalanced, so this runs only when the user posts.
 */
export const postableJournalEntrySchema = journalEntrySchema.superRefine((entry, ctx) => {
  const debit = sumCentavos(entry.lines, (l) => l.debit);
  const credit = sumCentavos(entry.lines, (l) => l.credit);
  if (debit <= 0) {
    ctx.addIssue({ code: "custom", path: ["lines"], message: "Enter the amounts before posting." });
  } else if (debit !== credit) {
    const diff = fromCentavos(Math.abs(debit - credit));
    ctx.addIssue({ code: "custom", path: ["lines"], message: `Total debits must equal total credits before posting (off by ₱${diff}).` });
  }
});

/** What the inputs hold (text). */
export type JournalEntryFormInput = z.input<typeof journalEntrySchema>;
/** What a valid form produces (canonical money strings), ready for the API. */
export type JournalEntryFormValues = z.output<typeof journalEntrySchema>;
