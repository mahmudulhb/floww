import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  ComplaintInput,
  ComplaintPatch,
  CustomerInput,
  InvoiceInput,
  LeadInteractionInput,
  LeadInput,
  PaymentInput,
  PricingScenarioInput,
  ProductInput,
  StockAdjustmentInput,
  UUID,
  Workspace,
} from '@/types';
import { useAppData } from '@/app/providers';

/** All TanStack Query hooks in one place: keys, queries and mutations. */

export const qk = {
  workspace: ['workspace'] as const,
  customers: ['customers'] as const,
  invoices: ['invoices'] as const,
  products: ['products'] as const,
  movements: (productId?: UUID) => ['movements', productId ?? 'all'] as const,
  scenarios: ['scenarios'] as const,
  leads: ['leads'] as const,
  interactions: (leadId: UUID) => ['interactions', leadId] as const,
  complaints: ['complaints'] as const,
  activity: ['activity'] as const,
};

export function useWorkspace() {
  const { client, ready, mode } = useAppData();
  return useQuery({
    queryKey: [...qk.workspace, mode],
    queryFn: () => client.workspace.get(),
    enabled: ready,
  });
}

export function useCustomers() {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: qk.customers, queryFn: () => client.customers.list(), enabled: ready });
}

export function useInvoices() {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: qk.invoices, queryFn: () => client.invoices.list(), enabled: ready });
}

export function useProducts() {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: qk.products, queryFn: () => client.products.list(), enabled: ready });
}

export function useMovements(productId?: UUID) {
  const { client, ready } = useAppData();
  return useQuery({
    queryKey: qk.movements(productId),
    queryFn: () => client.movements.list(productId),
    enabled: ready,
  });
}

export function useScenarios() {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: qk.scenarios, queryFn: () => client.scenarios.list(), enabled: ready });
}

export function useLeads() {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: qk.leads, queryFn: () => client.leads.list(), enabled: ready });
}

export function useInteractions(leadId: UUID | null) {
  const { client, ready } = useAppData();
  return useQuery({
    queryKey: qk.interactions(leadId ?? 'none'),
    queryFn: () => client.interactions.listByLead(leadId as UUID),
    enabled: ready && Boolean(leadId),
  });
}

export function useComplaints() {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: qk.complaints, queryFn: () => client.complaints.list(), enabled: ready });
}

export function useActivity(limit = 20) {
  const { client, ready } = useAppData();
  return useQuery({ queryKey: [...qk.activity, limit], queryFn: () => client.activity.list(limit), enabled: ready });
}

/* --------------------------------- toasts --------------------------------- */

function withToast<T>(fn: () => Promise<T>, successMsg: string): Promise<T> {
  return fn()
    .then((res) => {
      toast.success(successMsg);
      return res;
    })
    .catch((err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Something went wrong.');
      throw err;
    });
}

/* -------------------------------- mutations ------------------------------- */

export function useUpdateWorkspace() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Pick<Workspace, 'name' | 'currency' | 'allowNegativeStock'>>) =>
      client.workspace.update(patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.workspace });
      toast.success('Workspace settings saved.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not save settings.'),
  });
}

export function useCreateCustomer() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerInput) => client.customers.create(input),
    onSuccess: (customer) => {
      void qc.invalidateQueries({ queryKey: qk.customers });
      return customer;
    },
  });
}

export function useUpdateCustomer() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: Partial<CustomerInput> }) => client.customers.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.customers });
      toast.success('Customer updated.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not update customer.'),
  });
}

export function useDeleteCustomer() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.customers.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.customers });
      toast.success('Customer removed.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not remove customer.'),
  });
}

export function useCreateInvoice() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: InvoiceInput) => client.invoices.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.invoices });
      void qc.invalidateQueries({ queryKey: qk.activity });
      // The form may have created a customer inline just before the invoice.
      void qc.invalidateQueries({ queryKey: qk.customers });
    },
  });
}

export function useUpdateInvoice() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: Partial<InvoiceInput> }) => client.invoices.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.invoices });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useDeleteInvoice() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.invoices.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.invoices });
      void qc.invalidateQueries({ queryKey: qk.activity });
      toast.success('Draft invoice deleted.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not delete invoice.'),
  });
}

export function useMarkInvoiceSent() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.invoices.markSent(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.invoices });
      void qc.invalidateQueries({ queryKey: qk.activity });
      toast.success('Invoice marked as sent.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not mark as sent.'),
  });
}

export function useRecordPayment() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ invoiceId, payment }: { invoiceId: UUID; payment: PaymentInput }) =>
      client.invoices.addPayment(invoiceId, payment),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.invoices });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useRemovePayment() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ invoiceId, paymentId }: { invoiceId: UUID; paymentId: UUID }) => client.invoices.removePayment(invoiceId, paymentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.invoices });
      void qc.invalidateQueries({ queryKey: qk.activity });
      toast.success('Payment removed. The invoice balance was updated.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not remove the payment.'),
  });
}

export function useCreateProduct() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProductInput) => client.products.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.products });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useUpdateProduct() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: Partial<ProductInput> }) => client.products.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.products });
      void qc.invalidateQueries({ queryKey: qk.movements() });
    },
  });
}

export function useDeleteProduct() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.products.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.products });
      void qc.invalidateQueries({ queryKey: qk.activity });
      toast.success('Product archived.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not archive product.'),
  });
}

export function useAdjustStock() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StockAdjustmentInput) => client.products.adjustStock(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.products });
      void qc.invalidateQueries({ queryKey: qk.movements() });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useCreateScenario() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PricingScenarioInput) => client.scenarios.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.scenarios });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useUpdateScenario() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: Partial<PricingScenarioInput> }) => client.scenarios.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.scenarios });
    },
  });
}

export function useDeleteScenario() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.scenarios.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.scenarios });
      toast.success('Scenario deleted.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not delete scenario.'),
  });
}

export function useCreateLead() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LeadInput) => client.leads.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.leads });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useUpdateLead() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: Partial<LeadInput> }) => client.leads.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.leads });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useDeleteLead() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.leads.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.leads });
      toast.success('Lead removed.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not remove lead.'),
  });
}

export function useLogInteraction() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LeadInteractionInput) => client.interactions.log(input),
    onSuccess: (_data, input) => {
      void qc.invalidateQueries({ queryKey: qk.interactions(input.leadId) });
      void qc.invalidateQueries({ queryKey: qk.leads });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useCreateComplaint() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ComplaintInput) => client.complaints.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.complaints });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useUpdateComplaint() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: ComplaintPatch }) => client.complaints.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.complaints });
      void qc.invalidateQueries({ queryKey: qk.activity });
    },
  });
}

export function useDeleteComplaint() {
  const { client } = useAppData();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => client.complaints.remove(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.complaints });
      toast.success('Feedback removed.');
    },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not remove feedback.'),
  });
}

export { withToast };
