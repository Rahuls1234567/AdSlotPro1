import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, Plus, Trash2, Edit2, Save, X, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";

type WorkOrder = {
  id: number;
  clientId: number;
  businessSchoolName?: string | null;
  contactName?: string | null;
  status: string;
  totalAmount: string;
  createdAt: string;
  poUrl?: string | null;
  poApproved?: boolean | null;
  poApprovedAt?: string | null;
  paymentMode?: string | null;
  gstPercent?: string | null;
  createdByName?: string | null;
  createdOnDate?: string | null;
  createdOnTime?: string | null;
  proformaUrl?: string | null;
  proformaInvoiceId?: number | null;
  negotiationRequested?: boolean | null;
  negotiationReason?: string | null;
  negotiationRequestedAt?: string | null;
  customWorkOrderId?: string | null;
};

export default function WorkOrderDetailPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [loc] = useLocation();
  const idStr = useMemo(() => loc.split("/").pop() || "", [loc]);
  // Check if it's a custom work order ID (starts with WO) or an integer ID
  const isCustomId = idStr.startsWith('WO');
  const workOrderId = isCustomId ? idStr : Number(idStr);
  const [poUploadedUrl, setPoUploadedUrl] = useState<string | null>(null);
  const [showPoDialog, setShowPoDialog] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [queuedPoFileName, setQueuedPoFileName] = useState<string | null>(null);
  const [queuedPoFile, setQueuedPoFile] = useState<File | null>(null);
  const [paymentMode, setPaymentMode] = useState<string | undefined>(undefined);
  const [gstPercent, setGstPercent] = useState<string>("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [negotiateOpen, setNegotiateOpen] = useState(false);
  const [negotiationReason, setNegotiationReason] = useState("");
  const [itemPrices, setItemPrices] = useState<Record<number, string>>({});
  const [pendingBannerPreviews, setPendingBannerPreviews] = useState<Record<number, string>>({});
  const [pendingBannerFiles, setPendingBannerFiles] = useState<Record<number, File>>({});
  const [viewBannerDialog, setViewBannerDialog] = useState<{ open: boolean; url: string | null }>({ open: false, url: null });
  const [installments, setInstallments] = useState<Array<{ amount: number; dueDate: string; id?: number }>>([]);
  const [editingInstallmentIndex, setEditingInstallmentIndex] = useState<number | null>(null);
  const [showInstallmentDialog, setShowInstallmentDialog] = useState(false);

  const uploadPo = async (file: File) => {
    // Validate file size (10 MB limit)
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
    if (file.size > MAX_FILE_SIZE) {
      toast({ 
        title: 'File too large', 
        description: `File size exceeds 10 MB limit. Current size: ${(file.size / (1024 * 1024)).toFixed(2)} MB`, 
        variant: 'destructive' 
      });
      return;
    }

    const form = new FormData();
    form.append('file', file);
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/upload-po`, { method: 'POST', body: form });
      if (!res.ok) {
        let errorMessage = 'Upload failed';
        try {
          const errorData = await res.json();
          errorMessage = errorData.error || errorMessage;
        } catch {
          const errorText = await res.text();
          errorMessage = errorText || errorMessage;
        }
        throw new Error(errorMessage);
      }
      const out = await res.json();
      setPoUploadedUrl(out.poUrl || null);
      setQueuedPoFileName(null);
      setQueuedPoFile(null);
      // Refetch work order data to get updated poUrl
      await refetch();
      toast({ title: 'PO uploaded', description: 'Your PO has been uploaded successfully.' });
      setShowPoDialog(false);
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err?.message || 'Please try again', variant: 'destructive' });
    }
  };

  const { data, isLoading, refetch, error: workOrderError } = useQuery<{ workOrder: WorkOrder; items: any[]; releaseOrderId?: number | null; releaseOrderStatus?: string | null }>({
    queryKey: [`/api/work-orders/${workOrderId}`],
    enabled: isCustomId ? !!idStr : Number.isFinite(workOrderId as number),
  });

  const {
    data: invoiceList = [],
    isLoading: invoicesLoading,
    refetch: refetchInvoices,
  } = useQuery<any[]>({
    queryKey: [`/api/invoices/work-order/${workOrderId}`],
    enabled: isCustomId ? !!idStr : Number.isFinite(workOrderId as number),
  });

  const items = data?.items || [];
  const wo = data?.workOrder as (WorkOrder | undefined);

  // Fetch installments when payment mode is installment
  const { data: installmentsDataRaw, isLoading: installmentsLoading, refetch: refetchInstallments } = useQuery<Array<{ id: number; amount: string; dueDate: string; status: string; bookingId: number }>>({
    queryKey: [`/api/installments/work-order/${isCustomId ? idStr : workOrderId}`],
    enabled: (isCustomId ? !!idStr : Number.isFinite(workOrderId as number)) && (paymentMode === "installment" || wo?.paymentMode === "installment"),
  });

  // Sort installments by due date (earliest first) to ensure correct order
  const installmentsData = useMemo(() => {
    if (!installmentsDataRaw || installmentsDataRaw.length === 0) return [];
    return [...installmentsDataRaw].sort((a, b) => {
      try {
        const dateA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
        const dateB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
        if (isNaN(dateA)) return 1;
        if (isNaN(dateB)) return -1;
        return dateA - dateB; // Earliest first
      } catch {
        return 0;
      }
    });
  }, [installmentsDataRaw]);
  const releaseOrderId = (data as any)?.releaseOrderId || null;
  const releaseOrderStatus = (data as any)?.releaseOrderStatus || null;

  // Select the most recent proforma invoice (by generatedAt date)
  const proformaInvoice = useMemo(() => {
    const proformas = (invoiceList || []).filter((inv) => inv.invoiceType === "proforma");
    if (proformas.length === 0) return undefined;
    // Sort by generatedAt descending to get the most recent one
    return proformas.sort((a, b) => {
      const dateA = a.generatedAt ? new Date(a.generatedAt).getTime() : 0;
      const dateB = b.generatedAt ? new Date(b.generatedAt).getTime() : 0;
      return dateB - dateA; // Most recent first
    })[0];
  }, [invoiceList]);

  // Initialize payment mode from server data
  useEffect(() => {
    if (data?.workOrder?.paymentMode && !paymentMode) {
      setPaymentMode(data.workOrder.paymentMode);
    }
    if ((data?.workOrder as any)?.gstPercent != null && gstPercent === "") {
      setGstPercent(String((data?.workOrder as any)?.gstPercent ?? "0"));
    }
  }, [data?.workOrder?.paymentMode, data?.workOrder, paymentMode, gstPercent]);

  // Initialize item prices from server data
  useEffect(() => {
    if (data?.items && Object.keys(itemPrices).length === 0) {
      const initialPrices: Record<number, string> = {};
      data.items.forEach((it: any) => {
        initialPrices[it.id] = Number(it.unitPrice || 0).toString();
      });
      setItemPrices(initialPrices);
    }
  }, [data?.items]);

  // Initialize installments from server data
  useEffect(() => {
    if (installmentsData && installmentsData.length > 0) {
      const formatted = installmentsData.map(inst => ({
        id: inst.id,
        amount: Number(inst.amount),
        dueDate: inst.dueDate,
      }));
      setInstallments(formatted);
    } else if (paymentMode === "installment" && installmentsData && installmentsData.length === 0) {
      // Reset installments if payment mode is installment but no installments exist yet
      setInstallments([]);
    }
  }, [installmentsData, paymentMode]);

  // Reset installments when payment mode changes
  useEffect(() => {
    if (paymentMode !== "installment") {
      setInstallments([]);
    }
  }, [paymentMode]);

  const updateItem = useMutation({
    mutationFn: async ({ itemId, unitPrice }: { itemId: number; unitPrice: number }) => {
      const res = await fetch(`/api/work-orders/${workOrderId}/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitPrice }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: async () => {
      await refetch();
      toast({ title: "Saved", description: "Item price updated." });
    },
    onError: (e: any) => toast({ title: "Save failed", description: e?.message || "Try again", variant: "destructive" }),
  });

  const quote = useMutation({
    mutationFn: async () => {
      if (!paymentMode) {
        throw new Error("Please select a payment type before quoting");
      }
      const gst = Number(gstPercent);
      if (isNaN(gst) || gst < 0) {
        throw new Error("Please enter a valid GST percentage (0 or more)");
      }
      const updates = (data?.items || []).map((it: any) => {
        const price = itemPrices[it.id] !== undefined 
          ? Number(itemPrices[it.id] || 0)
          : Number(it.unitPrice || 0);
        if (isNaN(price) || price < 0) return null;
        return { itemId: it.id, unitPrice: price } as { itemId: number; unitPrice: number };
      }).filter(Boolean) as { itemId: number; unitPrice: number }[];

      if (updates.length > 0) {
        await Promise.all(
          updates.map(async (u) => {
            const r = await fetch(`/api/work-orders/${workOrderId}/items/${u.itemId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ unitPrice: u.unitPrice }),
            });
            if (!r.ok) throw new Error(await r.text());
            return r.json();
          })
        );
      }

      const res = await fetch(`/api/work-orders/${workOrderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "quoted", paymentMode, gstPercent: gst, quotedById: user?.id }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: async () => {
      await refetch();
      toast({ title: "Quote sent", description: "Client will see the updated quote." });
    },
    onError: (e: any) => toast({ title: "Failed to send quote", description: e?.message || "Try again", variant: "destructive" }),
  });

  const negotiate = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/work-orders/${workOrderId}/negotiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: negotiationReason }),
      });
      if (!res.ok) {
        let message = "Request failed";
        try {
          const data = await res.json();
          message = data?.error || message;
        } catch {
          message = await res.text();
        }
        throw new Error(message);
      }
      return res.json();
    },
    onSuccess: async () => {
      await refetch();
      toast({ title: "Negotiation requested", description: "Manager has been notified." });
      setNegotiationReason("");
      setNegotiateOpen(false);
    },
    onError: (e: any) => {
      toast({ title: "Failed", description: e?.message || "Could not send negotiation request", variant: "destructive" });
    },
  });

  const acceptQuote = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/work-orders/${workOrderId}/accept`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: async () => {
      await refetch();
      toast({ title: "Quote accepted", description: "Awaiting manager approval of your PO. Release Order will follow." });
    },
    onError: (e: any) => toast({ title: "Failed to accept", description: e?.message || "Try again", variant: "destructive" }),
  });

  const payInvoice = useMutation({
    mutationFn: async (invoiceId: number) => {
      const res = await fetch(`/api/invoices/${invoiceId}/pay`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([refetch(), refetchInvoices(), refetchInstallments()]);
      toast({ title: "Payment successful", description: "Payment recorded successfully." });
    },
    onError: (err: any) => {
      toast({ title: "Payment failed", description: err?.message || "Please try again", variant: "destructive" });
    },
  });

  const payInstallment = useMutation({
    mutationFn: async (installmentId: number) => {
      const res = await fetch(`/api/installments/${installmentId}/pay`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([refetch(), refetchInvoices(), refetchInstallments()]);
      toast({ title: "Installment paid", description: "Installment payment recorded successfully." });
    },
    onError: (err: any) => {
      toast({ title: "Payment failed", description: err?.message || "Please try again", variant: "destructive" });
    },
  });

  // Save installment schedule
  const saveInstallments = useMutation({
    mutationFn: async (schedule: Array<{ amount: number; dueDate: string }>) => {
      const res = await fetch(`/api/work-orders/${workOrderId}/installments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schedule, generatedById: user?.id }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: "Failed to save installments" }));
        throw new Error(errorData.error || "Failed to save installments");
      }
      return res.json();
    },
    onSuccess: async () => {
      await refetchInstallments();
      setShowInstallmentDialog(false);
      toast({ title: "Installments saved", description: "Installment schedule has been saved successfully." });
    },
    onError: (err: any) => {
      toast({ title: "Failed to save installments", description: err?.message || "Please try again", variant: "destructive" });
    },
  });

  const rejectWo = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/work-orders/${workOrderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "rejected", reason: rejectReason, actorId: user?.id }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: async () => {
      await refetch();
      setRejectOpen(false);
      setRejectReason("");
      toast({ title: "Work Order rejected", description: "The client has been notified." });
    },
    onError: (e: any) => toast({ title: "Failed to reject", description: e?.message || "Try again", variant: "destructive" }),
  });

  const proformaReady = Boolean(proformaInvoice);

  // Fetch release order to check payment status
  const { data: releaseOrderData } = useQuery<{ releaseOrder: any; items: any[]; workOrder?: any; client?: any }>({
    queryKey: releaseOrderId ? [`/api/release-orders/${releaseOrderId}`] : [],
    enabled: Number.isFinite(releaseOrderId || NaN),
  });

  const releaseOrder = releaseOrderData?.releaseOrder;

  // Check if payment is completed
  const paymentCompleted = proformaInvoice?.status === 'completed' || releaseOrder?.paymentStatus === 'completed';
  
  // Check if all banners are uploaded or have pending previews (excluding addons)
  const allBannersUploaded = items.filter((it: any) => !it.addonType).every((it: any) => it.bannerUrl || pendingBannerPreviews[it.id]);
  
  // Check if banners have been submitted to manager
  // Banners are considered submitted if release order status is beyond "pending_banner_upload"
  const bannersSubmitted = releaseOrder && 
    releaseOrder.status !== 'pending_banner_upload' && 
    releaseOrder.status !== null && 
    releaseOrder.status !== undefined;
  
  // Check if banners were rejected by manager
  // If rejected, status will be "pending_banner_upload" with rejectionReason
  const bannersRejected = releaseOrder?.status === 'pending_banner_upload' && !!releaseOrder?.rejectionReason;
  
  // When banners are rejected, check if new banners have been uploaded
  // New banners are indicated by pending banner files/previews
  const slotItems = items.filter((it: any) => !it.addonType);
  const hasNewBannerUploads = slotItems.some((it: any) => pendingBannerPreviews[it.id] || pendingBannerFiles[it.id]);
  
  // When rejected, ALL slots must have new banners uploaded (pending files/previews)
  // This ensures client actually uploaded new banners after rejection
  const allNewBannersUploaded = bannersRejected 
    ? slotItems.length > 0 && slotItems.every((it: any) => pendingBannerPreviews[it.id] || pendingBannerFiles[it.id])
    : true;
  
  // Button should be enabled when:
  // 1. Payment completed AND all banners uploaded
  // 2. Banners NOT already submitted
  // 3. If rejected, new banners must be uploaded for ALL slots
  const canSubmit = paymentCompleted && 
    allBannersUploaded && 
    !bannersSubmitted && 
    (bannersRejected ? allNewBannersUploaded : true);

  const PAGE_LABELS: Record<string, string> = {
    main: "Landing page",
    student_home: "Student home page",
    student_login: "Login page",
    aimcat_results_analysis: "AIMCAT results and analysis page",
    chat_pages: "Chat pages",
  };
  const humanize = (s?: string) => (s || "").replace(/[-_]/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
  // Calculate total automatically from item prices and GST
  const calcLocalTotal = useMemo(() => {
    const sum = (items || []).reduce((acc: number, it: any) => {
      const price = itemPrices[it.id] !== undefined 
        ? Number(itemPrices[it.id] || 0)
        : Number(it.unitPrice || 0);
      return acc + (isNaN(price) ? 0 : price);
    }, 0);
    const gst = Number(gstPercent || (wo as any)?.gstPercent || 0);
    const gstAmt = sum * (isNaN(gst) ? 0 : gst) / 100;
    return sum + gstAmt;
  }, [items, itemPrices, gstPercent, wo]);

  // Calculate total installment amount
  const totalInstallmentAmount = useMemo(() => {
    return installments.reduce((sum, inst) => sum + (inst.amount || 0), 0);
  }, [installments]);

  // Helper functions for installment management
  const addInstallment = () => {
    setInstallments([...installments, { amount: 0, dueDate: new Date().toISOString().split('T')[0] }]);
  };

  const updateInstallment = (index: number, updates: Partial<{ amount: number; dueDate: string }>) => {
    const updated = [...installments];
    updated[index] = { ...updated[index], ...updates };
    setInstallments(updated);
  };

  const removeInstallment = (index: number) => {
    setInstallments(installments.filter((_, i) => i !== index));
  };

  const handleSaveInstallments = () => {
    if (installments.length === 0) {
      toast({ title: "No installments", description: "Please add at least one installment.", variant: "destructive" });
      return;
    }

    const invalidAmount = installments.some(inst => !inst.amount || inst.amount <= 0);
    if (invalidAmount) {
      toast({ title: "Invalid amount", description: "All installment amounts must be greater than 0.", variant: "destructive" });
      return;
    }

    const invalidDate = installments.some(inst => !inst.dueDate);
    if (invalidDate) {
      toast({ title: "Invalid date", description: "All installments must have a due date.", variant: "destructive" });
      return;
    }

    const difference = Math.abs(totalInstallmentAmount - calcLocalTotal);
    if (difference > 1) { // Allow 1 rupee difference for rounding
      toast({ 
        title: "Amount mismatch", 
        description: `Total installments (₹${totalInstallmentAmount.toLocaleString()}) must equal work order total (₹${calcLocalTotal.toLocaleString()}).`, 
        variant: "destructive" 
      });
      return;
    }

    saveInstallments.mutate(installments.map(inst => ({ amount: inst.amount, dueDate: inst.dueDate })));
  };

  // Determine if reject button should be disabled
  // Enable reject button when PO is uploaded, even if client has accepted
  // Disable only for paid/active statuses, or quoted with no PO and no negotiation
  const rejectButtonDisabled = useMemo(() => {
    if (!wo) return false;
    const status = wo.status;
    
    // Check if PO is uploaded (either in current session or from database)
    // This includes both approved and unapproved POs
    const hasPo = !!(wo.poUrl || poUploadedUrl);
    
    // If PO is uploaded, always enable reject button (even for client_accepted status)
    // Manager should be able to reject even after client accepts if PO is uploaded
    if (hasPo) {
      // Only disable for final statuses where rejection doesn't make sense
      if (['paid', 'active'].includes(status)) {
        return true;
      }
      // Enable for all other statuses including client_accepted
      return false;
    }
    
    // If no PO uploaded:
    // - Disable for client_accepted/paid/active (no PO means can't reject at this stage)
    if (['client_accepted', 'paid', 'active'].includes(status)) {
      return true;
    }
    
    // For quoted status without PO:
    // - Enable if negotiation is requested
    // - Disable if no negotiation AND no PO
    if (status === 'quoted') {
      if (wo.negotiationRequested) {
        return false; // Enable button
      }
      return true; // Disable button (no PO and no negotiation)
    }
    
    // Enable for draft or other statuses
    return false;
  }, [wo, poUploadedUrl]);

  // Determine if send quote button should be disabled
  // Disable when client has accepted, paid, or active (quote already sent and accepted)
  // Also disable for quoted status with no negotiation and no PO
  const sendQuoteDisabled = useMemo(() => {
    if (!wo) return false;
    const status = wo.status;
    
    // Disable if client has accepted or later stages (quote already sent and accepted)
    if (['client_accepted', 'paid', 'active'].includes(status)) {
      return true;
    }
    
    // Check if PO is uploaded
    const hasPo = !!(wo.poUrl || poUploadedUrl);
    
    // For quoted status:
    // - Enable if negotiation is requested
    // - Enable if PO is uploaded (can update quote)
    // - Disable if no negotiation AND no PO
    if (status === 'quoted') {
      if (wo.negotiationRequested || hasPo) {
        return false; // Enable button
      }
      return true; // Disable button (no PO and no negotiation)
    }
    
    // Enable for draft or other statuses
    return false;
  }, [wo, poUploadedUrl]);

  const subtotalAmount = useMemo(
    () => items.reduce((sum: number, it: any) => sum + Number(it?.subtotal ?? it?.unitPrice ?? 0), 0),
    [items]
  );
  const gstPercentValue = (() => {
    const raw = Number((wo as any)?.gstPercent ?? 0);
    return isNaN(raw) ? 0 : raw;
  })();
  const gstAmount = subtotalAmount * gstPercentValue / 100;
  const totalDueAmount = subtotalAmount + gstAmount;

  // Calculate installment payment status for display
  const installmentPaymentStatus = useMemo(() => {
    if (!installmentsData || installmentsData.length === 0 || wo?.paymentMode !== 'installment') {
      return null;
    }
    const paidCount = installmentsData.filter(inst => inst.status === 'completed').length;
    const totalCount = installmentsData.length;
    const paidAmount = installmentsData
      .filter(inst => inst.status === 'completed')
      .reduce((sum, inst) => sum + Number(inst.amount || 0), 0);
    const totalAmount = installmentsData.reduce((sum, inst) => sum + Number(inst.amount || 0), 0);
    
    return {
      paidCount,
      totalCount,
      paidAmount,
      totalAmount,
      isFullyPaid: paidCount === totalCount && totalCount > 0,
      isPartiallyPaid: paidCount > 0 && paidCount < totalCount,
    };
  }, [installmentsData, wo?.paymentMode]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{wo ? `${wo.businessSchoolName || "Client"}_Work Order` : "Work Order"}</h1>
          {wo && (
            <p className="text-muted-foreground">{wo.customWorkOrderId || `WO #${wo.id}`} • {new Date(wo.createdAt).toLocaleString()}</p>
          )}
        </div>
        {wo && (
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary">{wo.status.replace(/_/g, " ")}</Badge>
            {installmentPaymentStatus && installmentPaymentStatus.isPartiallyPaid && (
              <Badge variant="default" className="bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 border-blue-200">
                {installmentPaymentStatus.paidCount} of {installmentPaymentStatus.totalCount} Installments Paid
              </Badge>
            )}
            {installmentPaymentStatus && installmentPaymentStatus.isFullyPaid && (
              <Badge variant="default" className="bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-200">
                ✓ All {installmentPaymentStatus.totalCount} Installments Paid
              </Badge>
            )}
            {Number(wo.totalAmount) > 0 || wo.status === 'quoted' ? (
              <span className="font-semibold">₹{Number(wo.totalAmount).toLocaleString()}</span>
            ) : (
              <span className="text-sm text-muted-foreground">Yet to be quoted</span>
            )}
            {wo.createdByName && (
              <span className="text-xs text-muted-foreground ml-2">Created by: {wo.createdByName}</span>
            )}
            {wo.createdOnDate && wo.createdOnTime && (
              <span className="text-xs text-muted-foreground ml-2">on {wo.createdOnDate} {wo.createdOnTime}</span>
            )}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="grid md:grid-cols-3 gap-6">
          <Skeleton className="h-64" />
          <Skeleton className="h-64 md:col-span-2" />
        </div>
      ) : workOrderError ? (
        <Card>
          <CardContent className="py-12">
            <div className="text-center text-muted-foreground">
              <p className="text-red-600">Error loading work order: {workOrderError instanceof Error ? workOrderError.message : 'Unknown error'}</p>
            </div>
          </CardContent>
        </Card>
      ) : !wo ? (
        <p className="text-muted-foreground">Work Order not found.</p>
      ) : (
        <div className="grid md:grid-cols-[2fr_1fr] gap-6">
          {/* Left: Items list (read-only details) */}
          <Card>
            <CardHeader>
              <CardTitle>Items</CardTitle>
              <CardDescription>All requested slots and channels</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {items.map((it: any) => {
                if (it.addonType) {
                  const addon = it.addonType === 'email' ? 'Email Campaign' : 'WhatsApp Campaign';
                  return (
                    <div key={it.id} className="flex items-center justify-between border rounded-md p-3 text-sm">
                      <div className="truncate">
                        <div className="font-medium truncate">{addon}</div>
                        <div className="text-muted-foreground">{it.startDate} → {it.endDate}</div>
                      </div>
                      <div className="text-right text-muted-foreground">
                        {((user?.role === 'manager' || user?.role === 'admin')
                          || (['quoted','client_accepted','paid','active'].includes(String(wo.status)) && Number(it.unitPrice) > 0))
                          ? `₹${Number(it.unitPrice).toLocaleString()}`
                          : 'Pending quote'}
                      </div>
                    </div>
                  );
                }

                const section = it.slot
                  ? (it.slot.mediaType === 'website'
                      ? `Website • ${PAGE_LABELS[it.slot.pageType] ?? humanize(it.slot.pageType)}`
                      : humanize(it.slot.mediaType))
                  : `Slot ${it.customSlotId || it.slot?.slotId || (it.slotId ? `#${it.slotId}` : 'Unknown')}`;
                const place = it.slot ? humanize(String(it.slot.position)) : "—";
                const name = it.slot?.dimensions || "—";
                return (
                  <div key={it.id} className="flex items-center justify-between border rounded-md p-3 text-sm">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="font-medium truncate">{section}</div>
                      <div className="text-muted-foreground">Place: {place}</div>
                      <div className="text-muted-foreground">Dimensions: {name}</div>
                      <div className="text-muted-foreground">{it.startDate} → {it.endDate}</div>
                      {releaseOrder?.rejectionReason && releaseOrder.status === 'pending_banner_upload' && it.bannerUrl && (
                        <div className="mt-2 text-xs text-destructive font-medium">
                          Banner rejected by manager
                        </div>
                      )}
                      {it.bannerUrl && (
                        <div className="mt-2">
                          <a href={it.bannerUrl} target="_blank" rel="noreferrer" className="text-xs underline text-blue-600">
                            View Banner
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="text-right text-muted-foreground">
                      {((user?.role === 'manager' || user?.role === 'admin')
                        || (['quoted','client_accepted','paid','active'].includes(String(wo.status)) && Number(it.unitPrice) > 0))
                        ? `₹${Number(it.unitPrice).toLocaleString()}`
                        : 'Pending quote'}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Right: Actions panel (role-based) */}
          {user?.role === 'manager' || user?.role === 'admin' ? (
            <Card>
              <CardHeader>
                <CardTitle>Pricing</CardTitle>
                <CardDescription>Update item prices and send/update quote</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {wo?.negotiationRequested && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    <div className="font-semibold text-amber-900">Client requested negotiation</div>
                    <div className="mt-1 whitespace-pre-wrap">{wo.negotiationReason}</div>
                    {wo.negotiationRequestedAt && (
                      <div className="mt-2 text-[11px] uppercase tracking-wide text-amber-600">
                        Received {new Date(wo.negotiationRequestedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                )}
                <div className="space-y-1">
                  <div className="text-sm font-medium">Payment Type</div>
                  <Select value={paymentMode} onValueChange={setPaymentMode}>
                    <SelectTrigger className="h-9 w-full">
                      <SelectValue placeholder="Select payment type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="full">Prepayment</SelectItem>
                      <SelectItem value="pay_later">Postpayment</SelectItem>
                      <SelectItem value="installment">Installments</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium">GST (%)</div>
                  <Input
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    placeholder="e.g., 18"
                    className="h-8 w-28"
                  />
                </div>
                {wo?.poUrl && (
                  <div className="flex items-center justify-between rounded-md border p-2 text-sm">
                    <div className="text-muted-foreground">PO</div>
                    <a className="underline" href={`/uploads/${wo.poUrl}`} target="_blank" rel="noreferrer">View PO</a>
                  </div>
                )}
                {items.map((it: any) => {
                  const label = it.addonType
                    ? (it.addonType === 'email' ? 'Email' : 'WhatsApp')
                    : (it.slot
                        ? (it.slot.mediaType === 'website'
                            ? `Website • ${PAGE_LABELS[it.slot.pageType] ?? humanize(it.slot.pageType)} • ${humanize(it.slot.position)}`
                            : `${humanize(it.slot.mediaType)} • ${humanize(it.slot.position)}`)
                        : `Slot ${it.customSlotId || it.slot?.slotId || (it.slotId ? `#${it.slotId}` : 'Unknown')}`);
                  const currentPrice = itemPrices[it.id] !== undefined 
                    ? itemPrices[it.id] 
                    : Number(it.unitPrice || 0).toString();
                  return (
                    <div key={it.id} className="flex items-center justify-between gap-2">
                      <div className="text-sm truncate">{label}</div>
                      <div className="flex items-center gap-2">
                        <Input
                          id={`price-${it.id}`}
                          value={currentPrice}
                          onChange={(e) => {
                            const value = e.target.value;
                            setItemPrices(prev => ({ ...prev, [it.id]: value }));
                          }}
                          className="w-28 h-8"
                          type="number"
                          min="0"
                          step="0.01"
                        />
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between pt-2 border-t mt-2">
                  <div className="text-sm text-muted-foreground">Total (incl. GST)</div>
                  <div className="font-semibold">₹{calcLocalTotal.toLocaleString()}</div>
                </div>
                {paymentMode === "installment" && (
                  <div className="space-y-2 pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-medium">Installment Schedule</div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowInstallmentDialog(true)}
                      >
                        <Plus className="h-4 w-4 mr-1" />
                        {installments.length > 0 ? "Edit" : "Set"} Schedule
                      </Button>
                    </div>
                    {installments.length > 0 && (
                      <div className="space-y-2 rounded-md border p-3 bg-muted/40 text-sm">
                        {installments.map((inst, idx) => (
                          <div key={idx} className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Installment {idx + 1}:</span>
                              <span>₹{inst.amount.toLocaleString()}</span>
                              <span className="text-muted-foreground">•</span>
                              <span>{inst.dueDate ? format(new Date(inst.dueDate), "MMM dd, yyyy") : "—"}</span>
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-2 border-t">
                          <span className="font-medium">Total:</span>
                          <span className={`font-semibold ${Math.abs(totalInstallmentAmount - calcLocalTotal) > 1 ? "text-red-600" : "text-green-600"}`}>
                            ₹{totalInstallmentAmount.toLocaleString()}
                          </span>
                        </div>
                        {Math.abs(totalInstallmentAmount - calcLocalTotal) > 1 && (
                          <div className="text-xs text-red-600 mt-1">
                            ⚠️ Total doesn't match work order total (₹{calcLocalTotal.toLocaleString()})
                          </div>
                        )}
                      </div>
                    )}
                    {installments.length === 0 && (
                      <div className="text-sm text-muted-foreground italic">
                        Click "Set Schedule" to define installment breakups with dates and amounts.
                      </div>
                    )}
                  </div>
                )}
                {wo?.poUrl && (
                  <div className="space-y-2">
                    {wo.poApproved ? (
                      <div className="flex items-center justify-between rounded-md border border-green-200 bg-green-50 p-2 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="text-green-800 font-medium">✓ PO Approved</span>
                          {wo.poApprovedAt && (
                            <span className="text-xs text-green-600">
                              {new Date(wo.poApprovedAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end -mt-1">
                        <Button 
                          size="sm" 
                          variant="secondary" 
                          onClick={async () => {
                            try {
                              const response = await fetch(`/api/work-orders/${workOrderId}/approve-po`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ actorId: user?.id }),
                              });
                              
                              if (!response.ok) {
                                const errorData = await response.json().catch(() => ({ error: "Unknown error" }));
                                throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
                              }
                              
                              await response.json();
                              await refetch();
                              toast({ title: "PO approved", description: "Accounts notified to upload the proforma invoice." });
                            } catch (error: any) {
                              const errorMessage = error?.message || "Could not approve PO";
                              toast({ title: "Failed", description: errorMessage, variant: "destructive" });
                            }
                          }}
                        >
                          Approve PO
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button 
                    size="sm" 
                    onClick={() => quote.mutate()} 
                    disabled={quote.isPending || sendQuoteDisabled}
                  >
                    {wo.status === 'quoted' ? 'Update Quote' : 'Send Quote'}
                  </Button>
                </div>
                <div className="flex justify-end">
                  <Button 
                    size="sm" 
                    variant="destructive" 
                    onClick={() => setRejectOpen(true)}
                    disabled={rejectButtonDisabled}
                  >
                    Reject Work Order
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
                <CardDescription>Manage this work order</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {wo.negotiationRequested && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    <div className="font-semibold text-amber-900">
                      Negotiation request sent
                    </div>
                    <div className="mt-1 whitespace-pre-wrap">
                      {wo.negotiationReason}
                    </div>
                    {wo.negotiationRequestedAt && (
                      <div className="mt-2 text-[11px] uppercase tracking-wide text-amber-600">
                        Sent {new Date(wo.negotiationRequestedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                )}
                {wo?.poUrl && (
                  <div className="flex items-center justify-between rounded-md border p-2 text-sm">
                    <div className="text-muted-foreground">PO</div>
                    <a className="underline" href={`/uploads/${wo.poUrl}`} target="_blank" rel="noreferrer">View PO</a>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">Status</div>
                  <div className="text-sm capitalize">{wo.status.replace(/_/g, ' ')}</div>
                </div>
                {wo.paymentMode && (
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-muted-foreground">Payment Type</div>
                    <div className="text-sm">
                      {wo.paymentMode === 'full' ? 'Prepayment' : wo.paymentMode === 'pay_later' ? 'Postpayment' : 'Installments'}
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">Total</div>
                  {(['quoted','client_accepted','paid','active'].includes(String(wo.status))) && Number(wo.totalAmount) > 0 ? (
                    <div className="font-semibold">₹{Number(wo.totalAmount).toLocaleString()}</div>
                  ) : (
                    <div className="text-sm text-muted-foreground">Pending quote</div>
                  )}
                </div>

                {wo.paymentMode === 'installment' && (
                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-semibold">Installment Schedule</div>
                      {installmentsData && installmentsData.length > 0 && (
                        <Badge variant="outline" className="text-xs">
                          {installmentsData.length} {installmentsData.length === 1 ? 'Installment' : 'Installments'}
                        </Badge>
                      )}
                    </div>
                    {installmentsLoading ? (
                      <div className="text-sm text-muted-foreground p-3 bg-muted/30 rounded-md">Loading installment schedule...</div>
                    ) : installmentsData && installmentsData.length > 0 ? (
                      <div className="space-y-2">
                        {installmentsData.map((inst, idx) => {
                          if (!inst.dueDate) return null;
                          let dueDate: Date;
                          try {
                            dueDate = new Date(inst.dueDate);
                            if (isNaN(dueDate.getTime())) return null;
                          } catch {
                            return null;
                          }
                          
                          // Check if overdue: date is today or in the past (and not completed)
                          const today = new Date();
                          today.setHours(0, 0, 0, 0); // Reset time to start of day
                          const dueDateOnly = new Date(dueDate);
                          dueDateOnly.setHours(0, 0, 0, 0); // Reset time to start of day
                          
                          const isOverdue = dueDateOnly <= today && inst.status !== 'completed';
                          const isUpcoming = dueDateOnly > today && inst.status !== 'completed';
                          
                          const formattedDate = dueDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
                          return (
                            <div key={inst.id || idx} className={`flex items-center justify-between text-sm p-3 rounded-md border ${isOverdue ? 'bg-red-50 dark:bg-red-900/10 border-red-200' : inst.status === 'completed' ? 'bg-green-50 dark:bg-green-900/10 border-green-200' : isUpcoming ? 'bg-blue-50 dark:bg-blue-900/10 border-blue-200' : 'bg-muted/50'}`}>
                              <div className="flex flex-col gap-1 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-base">Installment {idx + 1} of {installmentsData.length}</span>
                                  {isOverdue && (
                                    <Badge variant="destructive" className="text-xs">Overdue</Badge>
                                  )}
                                  {isUpcoming && (
                                    <Badge variant="default" className="bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 text-xs">
                                      Upcoming
                                    </Badge>
                                  )}
                                  {inst.status === 'completed' && (
                                    <Badge variant="default" className="bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400 text-xs">
                                      Paid
                                    </Badge>
                                  )}
                                  {!isOverdue && !isUpcoming && inst.status !== 'completed' && (
                                    <Badge variant="secondary" className="text-xs">Pending</Badge>
                                  )}
                                </div>
                                <div className="text-muted-foreground text-xs">
                                  <span className="font-medium">Pay ₹{Number(inst.amount || 0).toLocaleString()}</span>
                                  <span className="mx-1">•</span>
                                  <span>Due: {formattedDate}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-lg">₹{Number(inst.amount || 0).toLocaleString()}</span>
                                {inst.status !== 'completed' && inst.id && Number.isFinite(inst.id) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      if (inst.id && Number.isFinite(inst.id)) {
                                        payInstallment.mutate(Number(inst.id));
                                      } else {
                                        toast({ 
                                          title: "Payment error", 
                                          description: "Invalid installment ID. Please refresh the page.", 
                                          variant: "destructive" 
                                        });
                                      }
                                    }}
                                    disabled={payInstallment.isPending}
                                    className="text-xs h-7"
                                  >
                                    {payInstallment.isPending ? 'Processing...' : 'Pay'}
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        <div className="space-y-2 pt-2 border-t">
                          <div className="flex items-center justify-between text-sm font-semibold bg-muted/30 p-2 rounded-md">
                            <span>Total Amount</span>
                            <span className="text-green-600 text-base">
                              ₹{installmentsData.reduce((sum, inst) => sum + Number(inst.amount || 0), 0).toLocaleString()}
                            </span>
                          </div>
                          {installmentPaymentStatus && (
                            <>
                              {installmentPaymentStatus.isPartiallyPaid && (
                                <div className="flex items-center justify-between text-sm bg-blue-50 dark:bg-blue-900/10 p-3 rounded-md border border-blue-200">
                                  <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></div>
                                    <span className="text-blue-700 dark:text-blue-400 font-semibold">
                                      Partial Payment: {installmentPaymentStatus.paidCount} of {installmentPaymentStatus.totalCount} installments paid
                                    </span>
                                  </div>
                                  <span className="text-blue-600 dark:text-blue-400 font-bold">
                                    ₹{installmentPaymentStatus.paidAmount.toLocaleString()} / ₹{installmentPaymentStatus.totalAmount.toLocaleString()}
                                  </span>
                                </div>
                              )}
                              {installmentPaymentStatus.isFullyPaid && (
                                <div className="flex items-center justify-between text-sm bg-green-50 dark:bg-green-900/10 p-3 rounded-md border border-green-200">
                                  <div className="flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400" />
                                    <span className="text-green-700 dark:text-green-400 font-semibold">
                                      ✓ All {installmentPaymentStatus.totalCount} installments paid
                                    </span>
                                  </div>
                                  <span className="text-green-600 dark:text-green-400 font-bold">
                                    ₹{installmentPaymentStatus.paidAmount.toLocaleString()}
                                  </span>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="text-sm text-muted-foreground p-3 bg-muted/30 rounded-md">
                        Installment schedule will be set by the manager.
                      </div>
                    )}
                  </div>
                )}

                {invoicesLoading ? (
                  <div className="rounded-md border p-3 text-sm text-muted-foreground">
                    Loading invoice details…
                  </div>
                ) : proformaInvoice ? (
                  <div className="space-y-2 border-t pt-3">
                    <div className="text-sm font-medium">Proforma Invoice</div>
                    <div className="space-y-2 rounded-md border p-3 bg-muted/40 text-sm">
                      <div className="flex items-center justify-between">
                        <span>Invoice #</span>
                        <span>{proformaInvoice.id}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Status</span>
                        <span className={proformaInvoice.status === 'completed' ? 'text-emerald-600 font-medium' : 'text-orange-600 font-medium'}>
                          {proformaInvoice.status === 'completed' ? 'Paid' : 'Not Paid'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Invoice Amount</span>
                        <span>₹{Number(proformaInvoice.amount ?? 0).toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Subtotal</span>
                        <span>₹{subtotalAmount.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>GST ({gstPercentValue}%)</span>
                        <span>₹{gstAmount.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between font-semibold">
                        <span>Total Due</span>
                        <span>₹{totalDueAmount.toLocaleString()}</span>
                      </div>
                      {proformaInvoice.dueDate && (
                        <div className="flex items-center justify-between">
                          <span>Due Date</span>
                          <span>{new Date(proformaInvoice.dueDate).toLocaleDateString()}</span>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => window.open(`/api/invoices/${proformaInvoice.id}/pdf`, "_blank", "noopener")}
                        >
                          Download PDF
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => payInvoice.mutate(proformaInvoice.id)}
                          disabled={proformaInvoice.status === 'completed' || payInvoice.isPending}
                        >
                          {proformaInvoice.status === 'completed'
                            ? 'Paid'
                            : payInvoice.isPending
                              ? 'Processing…'
                              : wo?.paymentMode === 'installment' 
                                ? 'Pay Full Amount'
                                : 'Pay Now'}
                        </Button>
                      </div>
                    </div>
                    <div className="rounded-md border p-3 text-xs text-muted-foreground bg-muted/20">
                      The amounts above include every slot and add-on in this work order. Download the invoice for a printable copy.
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border p-3 text-sm text-muted-foreground">
                    Proforma invoice will appear here once the manager approves your PO.
                  </div>
                )}

                {wo.status === 'quoted' && (
                  <>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => {
                          setNegotiationReason(wo.negotiationReason || "");
                          setNegotiateOpen(true);
                        }}
                      >
                        {wo.negotiationRequested ? "Update Negotiation" : "Negotiate"}
                      </Button>
                      <Button size="sm" className="flex-1" onClick={() => setShowPoDialog(true)}>
                        {(poUploadedUrl || wo?.poUrl) ? 'Re-upload PO' : 'Upload PO'}
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        if (!(poUploadedUrl || wo?.poUrl)) {
                          toast({ title: 'Upload PO required', description: 'Please upload your Purchase Order, then accept the quotation.', variant: 'destructive' });
                          return;
                        }
                        acceptQuote.mutate();
                      }}
                      disabled={acceptQuote.isPending}
                    >
                      {acceptQuote.isPending ? 'Accepting…' : 'Accept Quote'}
                    </Button>
                  </>
                )}

              </CardContent>
            </Card>
          )}
        </div>
      )}
      {/* Upload PO dialog */}
      <Dialog open={showPoDialog} onOpenChange={setShowPoDialog}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Upload Purchase Order</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div
              className={`relative rounded-lg border-2 border-dashed p-6 text-center transition-colors ${isDragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/30 hover:border-primary/60'}`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  setQueuedPoFileName(file.name);
                  setQueuedPoFile(file);
                }
              }}
            >
              <input
                id="po-file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.gif,.html,.htm"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                if (!file) return;
                setQueuedPoFileName(file.name);
                setQueuedPoFile(file);
                }}
              />
              <label htmlFor="po-file-input" className="cursor-pointer block select-none">
                <div className="text-sm font-medium">Drag & drop your PO here</div>
                <div className="inline-block mt-3 px-3 py-1.5 rounded-md border text-sm">Choose file</div>
              </label>
            </div>
            
            {/* Supported formats and file size info */}
            <div className="rounded-md border bg-muted/30 p-3 space-y-2">
              <div className="text-xs font-medium text-foreground">Supported formats:</div>
              <div className="text-xs text-muted-foreground">
                JPG, PNG, GIF, HTML5, PDF
              </div>
              <div className="text-xs font-medium text-foreground mt-2">Maximum file size:</div>
              <div className="text-xs text-muted-foreground">
                10 MB
              </div>
            </div>

            {(queuedPoFileName || poUploadedUrl) && queuedPoFile && (
              <div className="rounded-md border p-3 space-y-1">
                <div className="text-xs font-medium text-foreground">Selected file:</div>
                <div className="text-xs text-muted-foreground">
                  {queuedPoFileName}
                </div>
                <div className="text-xs text-muted-foreground">
                  Size: {(queuedPoFile.size / (1024 * 1024)).toFixed(2)} MB
                </div>
                {queuedPoFile.size > 10 * 1024 * 1024 && (
                  <div className="text-xs text-red-600 font-medium mt-1">
                    File size exceeds 10 MB limit
                  </div>
                )}
              </div>
            )}
            
            {(queuedPoFileName || poUploadedUrl) && !queuedPoFile && (
              <div className="text-xs text-muted-foreground">
                {queuedPoFileName ? `Selected: ${queuedPoFileName}` : `Uploaded: ${poUploadedUrl}`}
              </div>
            )}
            {queuedPoFile && queuedPoFile.size <= 10 * 1024 * 1024 && (
              <div className="flex justify-end pt-2">
                <Button size="sm" onClick={() => uploadPo(queuedPoFile)}>
                  Upload
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={negotiateOpen}
        onOpenChange={(open) => {
          setNegotiateOpen(open);
          if (!open) setNegotiationReason("");
        }}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              {wo?.negotiationRequested ? "Update negotiation request" : "Request negotiation"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              value={negotiationReason}
              onChange={(e) => setNegotiationReason(e.target.value)}
              placeholder="Describe what you would like to negotiate (pricing, timeline, slots, etc.)"
              rows={5}
            />
            <div className="text-xs text-muted-foreground">
              This message is visible to the manager handling your work order.
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setNegotiationReason(""); setNegotiateOpen(false); }}>
                Cancel
              </Button>
              <Button
                onClick={() => negotiate.mutate()}
                disabled={!negotiationReason.trim() || negotiate.isPending}
              >
                {negotiate.isPending ? "Sending…" : wo?.negotiationRequested ? "Update Request" : "Send Request"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reject WO dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Reject Work Order</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="text-sm text-muted-foreground">
              Add an optional reason. The client will be notified.
            </div>
            <Textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason (optional)" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
              <Button variant="destructive" onClick={() => rejectWo.mutate()} disabled={rejectWo.isPending}>
                {rejectWo.isPending ? "Rejecting…" : "Reject Work Order"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* View Banner Dialog */}
      <Dialog open={viewBannerDialog.open} onOpenChange={(open) => setViewBannerDialog({ open, url: null })}>
        <DialogContent className="sm:max-w-[90vw] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>View Banner</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center items-center max-h-[80vh] overflow-auto">
            {viewBannerDialog.url && (
              <img 
                src={viewBannerDialog.url} 
                alt="Banner" 
                className="max-w-full max-h-[80vh] object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  const errorDiv = document.createElement('div');
                  errorDiv.className = 'text-center text-muted-foreground p-4';
                  errorDiv.textContent = 'Failed to load banner image';
                  e.currentTarget.parentElement?.appendChild(errorDiv);
                }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {wo && user?.role === 'client' && (wo.status === 'client_accepted' || wo.status === 'paid') && (
        <Card>
          <CardHeader>
            <CardTitle>Upload Banners</CardTitle>
            <CardDescription>Upload a banner for each slot, then submit to manager</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {releaseOrderStatus ? (
              <div className="text-xs text-muted-foreground">
                Current release order stage: <span className="font-medium text-foreground">{String(releaseOrderStatus).replace(/_/g, ' ')}</span>
              </div>
            ) : null}
            {releaseOrder?.rejectionReason && releaseOrder.status === 'pending_banner_upload' && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <div className="font-semibold">Banner Rejected by Manager</div>
                <div className="mt-1 whitespace-pre-wrap">{releaseOrder.rejectionReason}</div>
                {releaseOrder.rejectedAt && (
                  <div className="text-xs mt-2 text-destructive/80">
                    Rejected on {new Date(releaseOrder.rejectedAt).toLocaleString()}
                  </div>
                )}
              </div>
            )}
            
            {/* Supported formats and file size info */}
            <div className="rounded-md border bg-muted/30 p-3 space-y-2">
              <div className="text-xs font-medium text-foreground">Supported formats:</div>
              <div className="text-xs text-muted-foreground">
                JPG, PNG
              </div>
              <div className="text-xs font-medium text-foreground mt-2">Maximum file size:</div>
              <div className="text-xs text-muted-foreground">
                500 KB
              </div>
            </div>

            {items.filter((it: any) => !it.addonType).map((it: any) => {
              const bannerPreview = pendingBannerPreviews[it.id];
              const hasBanner = it.bannerUrl || bannerPreview;
              
              return (
                <div key={it.id} className="flex items-center justify-between gap-3 border rounded-md p-3">
                  <div className="text-sm">
                    {it.slot ? `${it.slot.mediaType} • ${it.slot.pageType} • ${it.slot.position}` : `Slot ${it.customSlotId || it.slot?.slotId || (it.slotId ? `#${it.slotId}` : 'Unknown')}`}
                  </div>
                  <div className="flex items-center gap-2">
                    {hasBanner ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setViewBannerDialog({ open: true, url: bannerPreview || it.bannerUrl });
                        }}
                      >
                        View
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">No banner</span>
                    )}
                    <label className="cursor-pointer">
                      <span className="inline-block px-3 py-1.5 text-sm border rounded-md hover:bg-muted transition">
                        {hasBanner ? "Update" : "Choose File"}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          
                          // Validate file type (JPG, PNG only)
                          const validTypes = ["image/jpeg", "image/png"];
                          if (!validTypes.includes(f.type)) {
                            toast({ 
                              title: 'Invalid File Type', 
                              description: 'Please upload a JPG or PNG image only.', 
                              variant: 'destructive' 
                            });
                            return;
                          }
                          
                          // Validate file size (below 500KB)
                          const maxSize = 500 * 1024; // 500KB
                          
                          if (f.size > maxSize) {
                            toast({ 
                              title: 'File too large', 
                              description: `Banner size must be below 500KB. Current size: ${(f.size / 1024).toFixed(2)}KB`, 
                              variant: 'destructive' 
                            });
                            return;
                          }
                          
                          // Create preview (don't upload yet) - stored for validation and later upload
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setPendingBannerPreviews(prev => ({
                              ...prev,
                              [it.id]: reader.result as string
                            }));
                            setPendingBannerFiles(prev => ({
                              ...prev,
                              [it.id]: f
                            }));
                          };
                          reader.readAsDataURL(f);
                        }}
                      />
                    </label>
                    {bannerPreview && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPendingBannerPreviews(prev => {
                            const newPrev = { ...prev };
                            delete newPrev[it.id];
                            return newPrev;
                          });
                          setPendingBannerFiles(prev => {
                            const newFiles = { ...prev };
                            delete newFiles[it.id];
                            return newFiles;
                          });
                        }}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="flex flex-col items-end gap-2">
              {!paymentCompleted ? (
                <div className="text-xs text-orange-600">
                  Payment must be completed before submitting banners
                </div>
              ) : !allBannersUploaded ? (
                <div className="text-xs text-orange-600">
                  Please upload banners for all slots before submitting
                </div>
              ) : bannersSubmitted && !bannersRejected ? (
                <div className="text-xs text-blue-600">
                  Banners submitted to manager - Awaiting review
                </div>
              ) : bannersRejected ? (
                <div className="text-xs text-red-600">
                  {allNewBannersUploaded 
                    ? "Banners rejected - New banners uploaded for all slots, ready to resubmit"
                    : "Banners rejected - Please upload new banners for all slots and resubmit"}
                </div>
              ) : (
                <div className="text-xs text-green-600">
                  Ready to submit banners to manager
                </div>
              )}
              <Button 
                size="sm" 
                disabled={!canSubmit}
                onClick={async () => {
                  // Double-check validation before submitting
                  if (!paymentCompleted) {
                    toast({ 
                      title: 'Payment Required', 
                      description: 'Please complete payment before submitting banners.', 
                      variant: 'destructive' 
                    });
                    return;
                  }
                  
                  if (!allBannersUploaded) {
                    const missingCount = items.filter((it: any) => !it.addonType && !it.bannerUrl && !pendingBannerPreviews[it.id]).length;
                    toast({ 
                      title: 'Banners Required', 
                      description: `Please upload banners for all ${missingCount} slot(s) before submitting.`, 
                      variant: 'destructive' 
                    });
                    return;
                  }
                  
                  // Prevent resubmission if already submitted (unless rejected)
                  if (bannersSubmitted && !bannersRejected) {
                    toast({ 
                      title: 'Already Submitted', 
                      description: 'Banners have already been submitted to manager. Awaiting review.', 
                      variant: 'default' 
                    });
                    return;
                  }
                  
                  // If rejected, ensure new banners are uploaded for all slots
                  if (bannersRejected && !allNewBannersUploaded) {
                    const missingCount = slotItems.filter((it: any) => !pendingBannerPreviews[it.id] && !pendingBannerFiles[it.id]).length;
                    toast({ 
                      title: 'New Banners Required', 
                      description: `Please upload new banners for all ${missingCount} slot(s) before resubmitting.`, 
                      variant: 'destructive' 
                    });
                    return;
                  }
                  
                  try {
                    // First, upload all pending banner files
                    const pendingItems = items.filter((it: any) => !it.addonType && pendingBannerFiles[it.id]);
                    for (const item of pendingItems) {
                      const file = pendingBannerFiles[item.id];
                      const fd = new FormData();
                      fd.append('file', file);
                      const res = await fetch(`/api/work-orders/${workOrderId}/items/${item.id}/upload-banner`, { method: 'POST', body: fd });
                      if (!res.ok) {
                        const error = await res.json();
                        throw new Error(error.error || 'Failed to upload banner');
                      }
                    }
                    
                    // Clear pending previews after successful uploads
                    setPendingBannerPreviews({});
                    setPendingBannerFiles({});
                    
                    // Then submit banners
                    const response = await fetch(`/api/work-orders/${workOrderId}/submit-banners`, { method: 'POST' });
                    if (!response.ok) {
                      const error = await response.json();
                      throw new Error(error.error || 'Failed to submit banners');
                    }
                    await response.json();
                    toast({ title: 'Submitted', description: 'Banners submitted to manager successfully.' });
                    await refetch();
                  } catch (err: any) {
                    toast({ 
                      title: 'Submission Failed', 
                      description: err?.message || 'Could not submit banners. Please try again.', 
                      variant: 'destructive' 
                    });
                  }
                }}
              >
                Submit to Manager
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Release Order card intentionally omitted here; use Release Orders tab instead */}

      {/* Installment Schedule Dialog */}
      <Dialog open={showInstallmentDialog} onOpenChange={setShowInstallmentDialog}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Set Installment Schedule</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Define installment breakups with dates and amounts. Total must equal ₹{calcLocalTotal.toLocaleString()}.
            </div>
            <div className="space-y-3">
              {installments.map((inst, idx) => {
                const dateValue = inst.dueDate ? new Date(inst.dueDate) : undefined;
                return (
                  <div key={idx} className="flex items-start gap-3 p-3 border rounded-lg">
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium min-w-[100px]">Installment {idx + 1}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs text-muted-foreground">Amount (₹)</label>
                          <Input
                            type="number"
                            value={inst.amount || ""}
                            onChange={(e) => {
                              const value = parseFloat(e.target.value) || 0;
                              updateInstallment(idx, { amount: value });
                            }}
                            placeholder="0.00"
                            min="0"
                            step="0.01"
                            className="h-9"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs text-muted-foreground">Due Date</label>
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className="w-full h-9 justify-start text-left font-normal"
                              >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {dateValue ? format(dateValue, "MMM dd, yyyy") : "Select date"}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar
                                mode="single"
                                selected={dateValue}
                                onSelect={(date) => {
                                  if (date) {
                                    updateInstallment(idx, { dueDate: date.toISOString().split('T')[0] });
                                  }
                                }}
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeInstallment(idx)}
                      className="mt-6"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                );
              })}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={addInstallment}
              className="w-full"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Installment
            </Button>
            {installments.length > 0 && (
              <div className="space-y-2 p-3 bg-muted/40 rounded-lg border-t">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Total Installments:</span>
                  <span className={`text-sm font-semibold ${Math.abs(totalInstallmentAmount - calcLocalTotal) > 1 ? "text-red-600" : "text-green-600"}`}>
                    ₹{totalInstallmentAmount.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Work Order Total:</span>
                  <span className="text-sm font-semibold">₹{calcLocalTotal.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t">
                  <span className="text-sm font-medium">Difference:</span>
                  <span className={`text-sm font-semibold ${Math.abs(totalInstallmentAmount - calcLocalTotal) > 1 ? "text-red-600" : "text-green-600"}`}>
                    ₹{Math.abs(totalInstallmentAmount - calcLocalTotal).toLocaleString()}
                  </span>
                </div>
                {Math.abs(totalInstallmentAmount - calcLocalTotal) > 1 && (
                  <div className="text-xs text-red-600 mt-1">
                    ⚠️ Total installments must equal work order total
                  </div>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowInstallmentDialog(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSaveInstallments}
                disabled={saveInstallments.isPending || installments.length === 0 || Math.abs(totalInstallmentAmount - calcLocalTotal) > 1}
              >
                {saveInstallments.isPending ? "Saving..." : "Save Schedule"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}


