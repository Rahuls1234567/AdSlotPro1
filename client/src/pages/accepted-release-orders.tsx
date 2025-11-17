import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLocation } from "wouter";
import { useState, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { Upload, FileText, Eye, X, User, Building2, Calendar, DollarSign, Package, Image as ImageIcon, ChevronDown, ChevronUp } from "lucide-react";

// Component to calculate and display payment status for a work order
function PaymentStatusBadge({ releaseOrder, workOrder }: { releaseOrder: any; workOrder?: any }) {
  const customWorkOrderId = releaseOrder.customWorkOrderId || workOrder?.customWorkOrderId;
  
  // Fetch installments if payment mode is installment
  const { data: installments = [] } = useQuery<Array<{ id: number; amount: string; dueDate: string; status: string }>>({
    queryKey: customWorkOrderId ? [`/api/installments/work-order/${customWorkOrderId}`] : [],
    enabled: !!customWorkOrderId,
  });

  const paymentMode = workOrder?.paymentMode;
  const isInstallment = paymentMode === 'installment';

  const paymentStatus = useMemo(() => {
    // If payment status is already completed, show Paid
    if (releaseOrder.paymentStatus === 'completed') {
      return { text: 'Paid', variant: 'default' as const };
    }

    // If installment mode, calculate based on installments
    if (isInstallment && installments.length > 0) {
      const paidCount = installments.filter(inst => inst.status === 'completed').length;
      const totalCount = installments.length;
      
      if (paidCount === 0) {
        return { text: 'Not Paid', variant: 'outline' as const };
      } else if (paidCount === totalCount) {
        return { text: 'Paid', variant: 'default' as const };
      } else {
        return { text: `${paidCount} of ${totalCount} Installments Paid`, variant: 'default' as const };
      }
    }

    // Default: use release order payment status
    return { 
      text: releaseOrder.paymentStatus === 'completed' ? 'Paid' : 'Not Paid', 
      variant: (releaseOrder.paymentStatus === 'completed' ? 'default' : 'outline') as const 
    };
  }, [releaseOrder.paymentStatus, isInstallment, installments]);

  return (
    <Badge variant={paymentStatus.variant}>
      {paymentStatus.text}
    </Badge>
  );
}

export default function AcceptedReleaseOrdersPage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [uploadingInvoiceId, setUploadingInvoiceId] = useState<number | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [selectedReleaseOrder, setSelectedReleaseOrder] = useState<any | null>(null);

  // Fetch all fully approved release orders (accepted, ready_for_it, ready_for_material)
  const { data: acceptedData = [], isLoading: loadingAccepted } = useQuery<Array<{ releaseOrder: any; items: any[]; workOrder?: any; client?: any; createdBy?: any }>>({
    queryKey: ["/api/release-orders", { status: "accepted" }],
  });
  
  const { data: readyForItData = [], isLoading: loadingReadyForIt } = useQuery<Array<{ releaseOrder: any; items: any[]; workOrder?: any; client?: any; createdBy?: any }>>({
    queryKey: ["/api/release-orders", { status: "ready_for_it" }],
  });
  
  const { data: readyForMaterialData = [], isLoading: loadingReadyForMaterial } = useQuery<Array<{ releaseOrder: any; items: any[]; workOrder?: any; client?: any; createdBy?: any }>>({
    queryKey: ["/api/release-orders", { status: "ready_for_material" }],
  });
  
  // Combine all fully approved release orders
  const data = [...acceptedData, ...readyForItData, ...readyForMaterialData];
  const isLoading = loadingAccepted || loadingReadyForIt || loadingReadyForMaterial;
  
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  
  const toggleRow = (roId: number) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(roId)) {
      newExpanded.delete(roId);
    } else {
      newExpanded.add(roId);
    }
    setExpandedRows(newExpanded);
  };
  
  const formatCurrency = (amount: string | number | null | undefined) => {
    if (!amount) return "₹0.00";
    const num = typeof amount === "string" ? parseFloat(amount) : amount;
    return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };
  
  const PAGE_LABELS: Record<string, string> = {
    main: "Landing page",
    student_home: "Student home page",
    student_login: "Login page",
    aimcat_results_analysis: "AIMCAT results and analysis page",
    chat_pages: "Chat pages",
  };
  
  const getMediaIcon = (mediaType: string) => {
    switch (mediaType?.toLowerCase()) {
      case "website": return "🌐";
      case "mobile": return "📱";
      case "magazine": return "📖";
      case "email": return "📧";
      case "whatsapp": return "💬";
      default: return "📦";
    }
  };

  const uploadTaxInvoiceMutation = useMutation({
    mutationFn: async ({ releaseOrderId, file }: { releaseOrderId: number; file: File }) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/release-orders/${releaseOrderId}/accounts-invoice`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/release-orders", { status: "accepted" }] });
      toast({
        title: "Success",
        description: "Tax invoice uploaded successfully",
      });
      setUploadDialogOpen(false);
      setSelectedReleaseOrder(null);
      setUploadingInvoiceId(null);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to upload tax invoice",
        variant: "destructive",
      });
      setUploadingInvoiceId(null);
    },
  });

  const handleUploadClick = (e: React.MouseEvent, releaseOrder: any) => {
    e.stopPropagation();
    setSelectedReleaseOrder(releaseOrder);
    setUploadDialogOpen(true);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type (PDF only)
    if (file.type !== "application/pdf") {
      toast({
        title: "Invalid file type",
        description: "Only PDF files are allowed",
        variant: "destructive",
      });
      return;
    }

    // Validate file size (10 MB limit)
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
    if (file.size > MAX_FILE_SIZE) {
      toast({
        title: "File too large",
        description: `File size exceeds 10 MB limit. Current size: ${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        variant: "destructive",
      });
      return;
    }

    if (selectedReleaseOrder) {
      setUploadingInvoiceId(selectedReleaseOrder.id);
      uploadTaxInvoiceMutation.mutate({
        releaseOrderId: selectedReleaseOrder.id,
        file,
      });
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Accepted Release Orders</h1>
        <p className="text-muted-foreground">Fully approved release orders ready for deployment.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Accepted R.O.</CardTitle>
          <CardDescription>Release orders approved by Manager, VP Sir, and PV Sir.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : data.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No accepted release orders yet.</p>
          ) : (
            <div className="space-y-4">
              {data.map(({ releaseOrder, items, workOrder, client, createdBy }) => {
                const isExpanded = expandedRows.has(releaseOrder.id);
                const slotItems = items.filter((it: any) => it.customSlotId && it.slot);
                const addonItems = items.filter((it: any) => it.addonType);
                
                return (
                  <Card
                    key={releaseOrder.id}
                    className="hover:shadow-md transition"
                  >
                    <CardHeader 
                      className="flex flex-row items-center justify-between cursor-pointer"
                      onClick={() => toggleRow(releaseOrder.id)}
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <CardTitle className="text-xl">
                            {releaseOrder.customRoNumber || `RO #${releaseOrder.id}`}
                          </CardTitle>
                          <span className="text-muted-foreground">•</span>
                          <CardTitle className="text-xl">
                            {workOrder?.customWorkOrderId || `WO #${releaseOrder.workOrderId || 'N/A'}`}
                          </CardTitle>
                        </div>
                        <CardDescription className="flex items-center gap-4 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            {new Date(releaseOrder.issuedAt).toLocaleDateString('en-US', { 
                              year: 'numeric', 
                              month: 'long', 
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                          <span className="flex items-center gap-1">
                            <Package className="h-4 w-4" />
                            {items.length} item{items.length === 1 ? "" : "s"}
                          </span>
                          {workOrder && (
                            <span className="flex items-center gap-1">
                              <DollarSign className="h-4 w-4" />
                              {formatCurrency(workOrder.totalAmount)}
                            </span>
                          )}
                          {client && (
                            <span className="flex items-center gap-1">
                              <User className="h-4 w-4" />
                              {client.name}
                            </span>
                          )}
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="default">Accepted</Badge>
                        <PaymentStatusBadge releaseOrder={releaseOrder} workOrder={workOrder} />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleRow(releaseOrder.id);
                          }}
                        >
                          {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </Button>
                      </div>
                    </CardHeader>
                    
                    {isExpanded && (
                      <CardContent className="space-y-4 pt-0">
                        {/* Client Information */}
                        {client && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-muted/50 rounded-lg">
                            <div>
                              <div className="text-sm font-semibold text-muted-foreground mb-1">Client Information</div>
                              <div className="flex items-center gap-2">
                                <User className="h-4 w-4 text-muted-foreground" />
                                <span className="font-medium">{client.name}</span>
                              </div>
                              {client.email && (
                                <div className="text-sm text-muted-foreground mt-1">{client.email}</div>
                              )}
                              {client.phone && (
                                <div className="text-sm text-muted-foreground">{client.phone}</div>
                              )}
                            </div>
                            {client.businessSchoolName && (
                              <div>
                                <div className="text-sm font-semibold text-muted-foreground mb-1">Business School</div>
                                <div className="flex items-center gap-2">
                                  <Building2 className="h-4 w-4 text-muted-foreground" />
                                  <span className="font-medium">{client.businessSchoolName}</span>
                                </div>
                                {client.schoolAddress && (
                                  <div className="text-sm text-muted-foreground mt-1">{client.schoolAddress}</div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        
                        {/* Work Order Information */}
                        {workOrder && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-blue-50/50 dark:bg-blue-950/10 rounded-lg border border-blue-200 dark:border-blue-900">
                            <div>
                              <div className="text-sm font-semibold text-muted-foreground mb-1">Work Order</div>
                              <div className="font-medium">{workOrder.customWorkOrderId || `WO #${workOrder.id}`}</div>
                              <div className="text-sm text-muted-foreground mt-1">
                                Status: <Badge variant="outline" className="ml-1">{workOrder.status}</Badge>
                              </div>
                            </div>
                            <div>
                              <div className="text-sm font-semibold text-muted-foreground mb-1">Total Amount</div>
                              <div className="font-semibold text-lg">{formatCurrency(workOrder.totalAmount)}</div>
                              <div className="text-sm text-muted-foreground mt-1">
                                Payment: <Badge variant="outline" className="ml-1">{workOrder.paymentMode}</Badge>
                              </div>
                            </div>
                            {workOrder.businessSchoolName && (
                              <div>
                                <div className="text-sm font-semibold text-muted-foreground mb-1">Contact</div>
                                <div className="font-medium">{workOrder.contactName || 'N/A'}</div>
                                <div className="text-sm text-muted-foreground mt-1">{workOrder.businessSchoolName}</div>
                              </div>
                            )}
                          </div>
                        )}
                        
                        {/* Items/Slots */}
                        <div>
                          <div className="text-sm font-semibold text-muted-foreground mb-3">Items & Slots</div>
                          <div className="space-y-2">
                            {slotItems.length > 0 && slotItems.map((item: any, idx: number) => (
                              <div key={idx} className="p-3 border rounded-lg bg-card">
                                <div className="flex items-start justify-between">
                                  <div className="flex-1">
                                    <div className="flex items-center gap-2 mb-2">
                                      <span className="text-lg">{getMediaIcon(item.slot?.mediaType)}</span>
                                      <span className="font-semibold">
                                        {item.slot?.mediaType?.charAt(0).toUpperCase() + item.slot?.mediaType?.slice(1) || 'Slot'}
                                      </span>
                                      {item.slot?.pageType && item.slot.mediaType === 'website' && (
                                        <>
                                          <span className="text-muted-foreground">•</span>
                                          <Badge variant="outline" className="text-xs">
                                            {PAGE_LABELS[item.slot.pageType] || item.slot.pageType.replace(/_/g, ' ')}
                                          </Badge>
                                        </>
                                      )}
                                      {item.customSlotId && (
                                        <>
                                          <span className="text-muted-foreground">•</span>
                                          <Badge variant="secondary" className="text-xs font-mono">
                                            {item.customSlotId}
                                          </Badge>
                                        </>
                                      )}
                                    </div>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                                      {item.slot?.position && (
                                        <div>
                                          <span className="text-muted-foreground">Position: </span>
                                          <span className="font-medium">{item.slot.position}</span>
                                        </div>
                                      )}
                                      {item.slot?.dimensions && (
                                        <div>
                                          <span className="text-muted-foreground">Dimensions: </span>
                                          <span className="font-medium">{item.slot.dimensions}</span>
                                        </div>
                                      )}
                                      <div>
                                        <span className="text-muted-foreground">Dates: </span>
                                        <span className="font-medium">
                                          {new Date(item.startDate).toLocaleDateString()} - {new Date(item.endDate).toLocaleDateString()}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-muted-foreground">Price: </span>
                                        <span className="font-medium">{formatCurrency(item.unitPrice)}</span>
                                      </div>
                                    </div>
                                    {item.bannerUrl && (
                                      <div className="mt-2 flex items-center gap-2">
                                        <ImageIcon className="h-4 w-4 text-green-600" />
                                        <span className="text-sm text-green-600 font-medium">Banner Uploaded</span>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            window.open(`/uploads/${item.bannerUrl}`, "_blank", "noopener");
                                          }}
                                          className="h-6 text-xs"
                                        >
                                          View
                                        </Button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                            
                            {addonItems.length > 0 && addonItems.map((item: any, idx: number) => (
                              <div key={idx} className="p-3 border rounded-lg bg-card">
                                <div className="flex items-center gap-2">
                                  <span className="text-lg">{item.addonType === 'email' ? '📧' : '💬'}</span>
                                  <span className="font-semibold capitalize">{item.addonType} Addon</span>
                                  <div className="ml-auto text-sm">
                                    <span className="text-muted-foreground">Dates: </span>
                                    <span className="font-medium">
                                      {new Date(item.startDate).toLocaleDateString()} - {new Date(item.endDate).toLocaleDateString()}
                                    </span>
                                    <span className="text-muted-foreground ml-2">Price: </span>
                                    <span className="font-medium">{formatCurrency(item.unitPrice)}</span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                        
                        {/* Tax Invoice Section */}
                        <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm font-medium">Tax Invoice:</span>
                            {releaseOrder.accountsInvoiceUrl ? (
                              <span className="text-green-600 font-medium flex items-center gap-1">
                                <FileText className="h-3 w-3" />
                                Uploaded
                              </span>
                            ) : (
                              <span className="text-orange-600 font-medium">Pending</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {(user?.role === "accounts" || user?.role === "admin") && (
                              <Button
                                variant={releaseOrder.accountsInvoiceUrl ? "outline" : "default"}
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUploadClick(e, releaseOrder);
                                }}
                                disabled={uploadingInvoiceId === releaseOrder.id}
                                className="gap-2"
                              >
                                <Upload className="h-4 w-4" />
                                {releaseOrder.accountsInvoiceUrl ? "Replace" : "Upload"} Tax Invoice
                              </Button>
                            )}
                            {releaseOrder.accountsInvoiceUrl && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(`/uploads/${releaseOrder.accountsInvoiceUrl}`, "_blank", "noopener");
                                }}
                                className="gap-2"
                              >
                                <Eye className="h-4 w-4" />
                                View
                              </Button>
                            )}
                            <Button
                              variant="default"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/release-orders/${releaseOrder.customRoNumber || releaseOrder.id}`);
                              }}
                            >
                              View Full Details
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upload Tax Invoice Dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Upload Tax Invoice</DialogTitle>
            <DialogDescription>
              Upload the tax invoice for Release Order #{selectedReleaseOrder?.id}
            </DialogDescription>
          </DialogHeader>
          {selectedReleaseOrder && (
            <div className="space-y-4">
              <div className="space-y-2 text-sm">
                <div>
                  <span className="text-muted-foreground">Release Order:</span>{" "}
                  <span className="font-medium">RO #{selectedReleaseOrder.id}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Work Order:</span>{" "}
                  <span className="font-medium">{selectedReleaseOrder.workOrder?.customWorkOrderId || `WO #${selectedReleaseOrder.workOrderId}`}</span>
                </div>
                {selectedReleaseOrder.accountsInvoiceUrl && (
                  <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                    <div className="font-semibold">Current Invoice</div>
                    <div className="mt-1">{selectedReleaseOrder.accountsInvoiceUrl}</div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2 gap-2"
                      onClick={() => window.open(`/uploads/${selectedReleaseOrder.accountsInvoiceUrl}`, "_blank", "noopener")}
                    >
                      <Eye className="h-4 w-4" />
                      View Current Invoice
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Select PDF File</label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handleFileSelect}
                  disabled={uploadingInvoiceId === selectedReleaseOrder.id}
                  className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
                />
                <p className="text-xs text-muted-foreground">
                  Only PDF files are allowed. Maximum file size: 10 MB
                </p>
              </div>

              {uploadingInvoiceId === selectedReleaseOrder.id && (
                <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                  <div className="flex items-center gap-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-800"></div>
                    <span>Uploading tax invoice...</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    setUploadDialogOpen(false);
                    setSelectedReleaseOrder(null);
                    setUploadingInvoiceId(null);
                  }}
                  disabled={uploadingInvoiceId === selectedReleaseOrder.id}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}


