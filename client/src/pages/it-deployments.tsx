import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { useLocation, Redirect } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Server, CheckCircle, XCircle, Clock, Upload, Download, Eye, AlertCircle } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";

interface ReleaseOrderEntry {
  releaseOrder: any;
  items: any[];
  workOrder?: any;
  client?: any;
  createdBy?: any;
}

const formatCurrency = (value: number | string | null | undefined) => {
  const num = Number(value ?? 0);
  return `₹${num.toLocaleString()}`;
};

const humanize = (value?: string | null) => (value ? value.replace(/_/g, " ") : "");

const PAGE_LABELS: Record<string, string> = {
  main: "Landing page",
  student_home: "Student home page",
  student_login: "Login page",
  aimcat_results_analysis: "AIMCAT results and analysis page",
  chat_pages: "Chat pages",
};

export default function ITDeploymentsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [deployDialogOpen, setDeployDialogOpen] = useState(false);

  if (!user || user.role !== "it") {
    return <Redirect to="/" />;
  }

  // Fetch release orders ready for IT (both accepted and ready_for_it status)
  const { data: acceptedOrders = [], isLoading } = useQuery<ReleaseOrderEntry[]>({
    queryKey: ["/api/release-orders", { status: "ready_for_it" }],
  });

  // Also fetch accepted orders to get all items
  const { data: acceptedOrdersAlt = [] } = useQuery<ReleaseOrderEntry[]>({
    queryKey: ["/api/release-orders", { status: "accepted" }],
  });

  // Fetch deployed release orders to show already deployed items
  const { data: deployedOrders = [] } = useQuery<ReleaseOrderEntry[]>({
    queryKey: ["/api/release-orders", { status: "deployed" }],
  });

  // Note: We don't fetch ready_for_material orders here because magazine slots go to Material team, not IT team
  // Only fetch orders that are relevant for IT team (ready_for_it, accepted, deployed)

  // Combine all to get all items (remove duplicates by release order ID)
  // Exclude ready_for_material orders as they contain magazine slots for Material team
  const allOrders = useMemo(() => {
    const combined = [...acceptedOrders, ...acceptedOrdersAlt, ...deployedOrders];
    const unique = new Map();
    combined.forEach(order => {
      const roId = order.releaseOrder.id;
      if (!unique.has(roId)) {
        unique.set(roId, order);
      }
    });
    return Array.from(unique.values());
  }, [acceptedOrders, acceptedOrdersAlt, deployedOrders]);

  // Fetch deployments from database
  const { data: deployments = [], isLoading: loadingDeployments } = useQuery<any[]>({
    queryKey: ["/api/deployments"],
  });

  // Fetch ALL release orders to ensure we capture all deployments regardless of status
  // This ensures deployed items show up even if release order status changed
  const { data: allReleaseOrders = [] } = useQuery<ReleaseOrderEntry[]>({
    queryKey: ["/api/release-orders"],
    enabled: deployments.length > 0, // Only fetch if we have deployments
  });

  // Combine all orders - prioritize status-specific ones, then add any missing ones from allReleaseOrders
  // Exclude ready_for_material orders as they contain magazine slots for Material team
  const allOrdersWithDeployments = useMemo(() => {
    const combined = [...allOrders];
    const existingIds = new Set(allOrders.map(o => o.releaseOrder.id));
    
    // Add any release orders from allReleaseOrders that have deployments but aren't in allOrders
    // But exclude ready_for_material status (magazine slots go to Material team)
    if (allReleaseOrders.length > 0 && deployments.length > 0) {
      const deploymentRoIds = new Set(deployments.map((d: any) => d.releaseOrderId).filter(Boolean));
      allReleaseOrders.forEach(order => {
        // Skip ready_for_material orders - they're for Material team
        if (order.releaseOrder.status === 'ready_for_material') return;
        
        if (deploymentRoIds.has(order.releaseOrder.id) && !existingIds.has(order.releaseOrder.id)) {
          combined.push(order);
          existingIds.add(order.releaseOrder.id);
        }
      });
    }
    
    return combined;
  }, [allOrders, allReleaseOrders, deployments]);

  // Get items that need deployment (have banners)
  // Exclude magazine slots - they go to Material team, not IT team
  // Only include: website, mobile, email, whatsapp slots
  const itemsToDeploy = useMemo(() => {
    return allOrdersWithDeployments.flatMap((entry) =>
      entry.items
        .filter((it: any) => {
          // Filter out addons
          if (it.addonType) return false;
          // Filter out magazine slots - they go to Material team
          if (it.slot?.mediaType === 'magazine') return false;
          // Only include items with banners
          return !!it.bannerUrl;
        })
        .map((it: any) => {
          // Find deployment for this work order item
          const deployment = deployments.find((d: any) => d.workOrderItemId === it.id);
          
          // Determine deployment status
          let deploymentStatus: "pending" | "deployed" | "expired" = "pending";
          if (deployment) {
            if (deployment.status === "expired") {
              deploymentStatus = "expired";
            } else if (deployment.status === "deployed") {
              // Check if campaign has expired
              const endDate = new Date(it.endDate);
              const now = new Date();
              if (endDate < now) {
                deploymentStatus = "expired";
              } else {
                deploymentStatus = "deployed";
              }
            } else {
              deploymentStatus = "pending";
            }
          } else {
            // No deployment record, check if campaign has expired
            const endDate = new Date(it.endDate);
            const now = new Date();
            if (endDate < now) {
              deploymentStatus = "expired";
            } else {
              deploymentStatus = "pending";
            }
          }

          return {
            ...it,
            releaseOrder: entry.releaseOrder,
            workOrder: entry.workOrder,
            client: entry.client,
            slot: it.slot,
            deploymentStatus,
            deployment, // Include deployment data
          };
        })
    );
  }, [allOrdersWithDeployments, deployments]);

  // Separate by status
  const pendingItems = itemsToDeploy.filter((item) => item.deploymentStatus === "pending");
  const deployedItems = itemsToDeploy.filter((item) => item.deploymentStatus === "deployed");
  const expiredItems = itemsToDeploy.filter((item) => item.deploymentStatus === "expired");

  // Check for items expiring in 2 days
  const now = new Date();
  const twoDaysFromNow = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const expiringSoon = itemsToDeploy.filter((item) => {
    const endDate = new Date(item.endDate);
    return endDate <= twoDaysFromNow && endDate > now;
  });

  const deployBannerMutation = useMutation({
    mutationFn: async ({ releaseOrder, itemId, bannerUrl }: { releaseOrder: any; itemId: number; bannerUrl: string }) => {
      // Validate user exists
      if (!user?.id) {
        throw new Error("User not authenticated. Please log in again.");
      }

      // Determine if we should send customRoNumber or releaseOrderId
      const isCustomId = typeof releaseOrder.customRoNumber === 'string' && releaseOrder.customRoNumber.startsWith('RO');
      const payload: any = {
        workOrderItemId: itemId,
        bannerUrl,
        deployedById: user.id,
      };
      
      if (isCustomId) {
        payload.customRoNumber = releaseOrder.customRoNumber;
      } else {
        payload.releaseOrderId = releaseOrder.id;
      }

      return await apiRequest("POST", "/api/deployments/deploy", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/release-orders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/release-orders", { status: "ready_for_it" }] });
      queryClient.invalidateQueries({ queryKey: ["/api/release-orders", { status: "accepted" }] });
      queryClient.invalidateQueries({ queryKey: ["/api/deployments"] });
      toast({
        title: "Success",
        description: "Banner deployed successfully to slot",
      });
      setDeployDialogOpen(false);
      setSelectedItem(null);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to deploy banner",
        variant: "destructive",
      });
    },
  });

  const getSlotInfo = (item: any) => {
    if (item.slot) {
      return {
        mediaType: item.slot.mediaType,
        pageType: item.slot.pageType,
        position: item.slot.position,
        dimensions: item.slot.dimensions,
        magazinePageNumber: item.slot.magazinePageNumber,
      };
    }
    return {
      mediaType: "Unknown",
      pageType: "Unknown",
      position: "Unknown",
      dimensions: "Unknown",
      magazinePageNumber: null,
    };
  };

  const renderDeploymentItem = (item: any, showActions = true) => {
    const slotInfo = getSlotInfo(item);
    let section = '';
    if (slotInfo.mediaType === 'website') {
      section = `Website • ${PAGE_LABELS[slotInfo.pageType] ?? humanize(slotInfo.pageType)}`;
    } else if (slotInfo.mediaType === 'magazine') {
      section = `Magazine • ${slotInfo.position || 'N/A'}`;
      if (item.slot?.magazinePageNumber) {
        section += ` (Page ${item.slot.magazinePageNumber})`;
      }
    } else {
      section = humanize(slotInfo.mediaType);
    }
    
    const isExpiringSoon = expiringSoon.some(exp => exp.id === item.id);
    const deployment = item.deployment;

    return (
      <Card key={`${item.releaseOrder.id}-${item.id}`}>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg">
              {item.releaseOrder.customRoNumber || `RO #${item.releaseOrder.id}`}
              {item.workOrder?.customWorkOrderId && ` • ${item.workOrder.customWorkOrderId}`}
            </CardTitle>
            <CardDescription>
              {item.client?.name || item.workOrder?.contactName || `Client #${item.workOrder?.clientId}`}
            </CardDescription>
          </div>
          <Badge variant={item.deploymentStatus === "deployed" ? "default" : item.deploymentStatus === "expired" ? "destructive" : "secondary"}>
            {item.deploymentStatus === "deployed" ? "Deployed" : item.deploymentStatus === "expired" ? "Expired" : "Pending"}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Slot Details</p>
                <p className="font-medium">{section}</p>
                <p className="text-xs text-muted-foreground">
                  {slotInfo.mediaType === 'magazine' && slotInfo.magazinePageNumber 
                    ? `Page ${slotInfo.magazinePageNumber} • ` 
                    : ''}
                  Position: {slotInfo.position} • {slotInfo.dimensions}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Campaign Period</p>
                <p className="font-medium">{item.startDate} → {item.endDate}</p>
                {isExpiringSoon && (
                  <div className="mt-2 flex items-center gap-1 text-xs text-orange-600 font-medium">
                    <AlertCircle className="h-3 w-3" />
                    Expiring soon (within 2 days)
                  </div>
                )}
              </div>
            </div>

            {/* Deployment Information */}
            {deployment && item.deploymentStatus === "deployed" && (
              <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                <p className="font-semibold">Deployment Information</p>
                <div className="mt-1 space-y-1 text-xs">
                  <p>Deployed on: {new Date(deployment.deployedAt).toLocaleString()}</p>
                  {deployment.customSlotId && (
                    <p>Slot ID: {deployment.customSlotId}</p>
                  )}
                  <p>Status: {deployment.status}</p>
                </div>
              </div>
            )}

            {item.deploymentStatus === "expired" && deployment && (
              <div className="rounded-md border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800">
                <p className="font-semibold">Expired Deployment</p>
                <div className="mt-1 space-y-1 text-xs">
                  <p>Deployed on: {new Date(deployment.deployedAt).toLocaleString()}</p>
                  <p>Campaign ended: {new Date(item.endDate).toLocaleString()}</p>
                </div>
              </div>
            )}
            
            {item.bannerUrl && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(item.bannerUrl, "_blank", "noopener")}
                  className="gap-2"
                >
                  <Eye className="h-4 w-4" />
                  View Banner
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const link = document.createElement('a');
                    link.href = item.bannerUrl;
                    link.download = `banner-${item.releaseOrder.id}-${item.id}.${item.bannerUrl.split('.').pop()}`;
                    link.click();
                  }}
                  className="gap-2"
                >
                  <Download className="h-4 w-4" />
                  Download
                </Button>
                {showActions && item.deploymentStatus === "pending" && (
                  <Button
                    onClick={() => {
                      setSelectedItem(item);
                      setDeployDialogOpen(true);
                    }}
                    className="gap-2"
                    disabled={deployBannerMutation.isPending}
                  >
                    <Upload className="h-4 w-4" />
                    Deploy to Slot
                  </Button>
                )}
                {showActions && item.deploymentStatus === "deployed" && (
                  <Button
                    variant="outline"
                    onClick={() => navigate(`/release-orders/${item.releaseOrder.customRoNumber || item.releaseOrder.id}`)}
                    size="sm"
                  >
                    View Details
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-8 p-6">
      <div>
        <h1 className="text-3xl font-bold">Banner Deployments</h1>
        <p className="text-muted-foreground">Deploy approved banners to their respective slots</p>
      </div>

      {expiringSoon.length > 0 && (
        <Card className="border-orange-200 bg-orange-50">
          <CardHeader>
            <CardTitle className="text-orange-900 flex items-center gap-2">
              <AlertCircle className="h-5 w-5" />
              Expiring Soon Alerts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-orange-800">
              {expiringSoon.length} banner{expiringSoon.length === 1 ? "" : "s"} expiring within 2 days. 
              Ensure backup banners are ready.
            </p>
            <div className="mt-4 space-y-2">
              {expiringSoon.map((item) => (
                <div key={`exp-${item.releaseOrder.id}-${item.id}`} className="text-sm text-orange-900">
                  RO #{item.releaseOrder.id} • {item.endDate} • {getSlotInfo(item).mediaType} • {getSlotInfo(item).position}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="pending" className="w-full">
        <TabsList>
          <TabsTrigger value="pending">
            Pending Deployment ({pendingItems.length})
          </TabsTrigger>
          <TabsTrigger value="deployed">
            Deployed ({deployedItems.length})
          </TabsTrigger>
          <TabsTrigger value="expired">
            Expired ({expiredItems.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="space-y-4">
          {isLoading || loadingDeployments ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-48 w-full" />
              ))}
            </div>
          ) : pendingItems.length === 0 ? (
            <Card>
              <CardContent className="py-12">
                <div className="text-center text-muted-foreground">
                  <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No banners pending deployment</p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {pendingItems
                .slice()
                .sort((a, b) => {
                  // Sort by release order issuedAt (latest first)
                  const dateA = a.releaseOrder?.issuedAt ? new Date(a.releaseOrder.issuedAt).getTime() : 0;
                  const dateB = b.releaseOrder?.issuedAt ? new Date(b.releaseOrder.issuedAt).getTime() : 0;
                  // If dates are equal, sort by ID (latest first)
                  if (dateB === dateA) {
                    return (b.releaseOrder?.id || 0) - (a.releaseOrder?.id || 0);
                  }
                  return dateB - dateA;
                })
                .map((item) => renderDeploymentItem(item, true))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="deployed" className="space-y-4">
          {loadingDeployments ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-48 w-full" />
              ))}
            </div>
          ) : deployedItems.length === 0 ? (
            <Card>
              <CardContent className="py-12">
                <div className="text-center text-muted-foreground">
                  <CheckCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No deployed banners</p>
                  <p className="text-xs mt-2">Deploy banners from the "Pending Deployment" tab to see them here.</p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {deployedItems
                .slice()
                .sort((a, b) => {
                  // Sort by deployment date (latest first), fallback to release order issuedAt
                  const dateA = a.deployment?.deployedAt 
                    ? new Date(a.deployment.deployedAt).getTime() 
                    : (a.releaseOrder?.issuedAt ? new Date(a.releaseOrder.issuedAt).getTime() : 0);
                  const dateB = b.deployment?.deployedAt 
                    ? new Date(b.deployment.deployedAt).getTime() 
                    : (b.releaseOrder?.issuedAt ? new Date(b.releaseOrder.issuedAt).getTime() : 0);
                  // If dates are equal, sort by ID (latest first)
                  if (dateB === dateA) {
                    return (b.deployment?.id || b.releaseOrder?.id || 0) - (a.deployment?.id || a.releaseOrder?.id || 0);
                  }
                  return dateB - dateA;
                })
                .map((item) => renderDeploymentItem(item, false))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="expired" className="space-y-4">
          {loadingDeployments ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-48 w-full" />
              ))}
            </div>
          ) : expiredItems.length === 0 ? (
            <Card>
              <CardContent className="py-12">
                <div className="text-center text-muted-foreground">
                  <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No expired banners</p>
                  <p className="text-xs mt-2">Banners that have passed their campaign end date will appear here.</p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {expiredItems
                .slice()
                .sort((a, b) => {
                  // Sort by end date (latest first)
                  const dateA = new Date(a.endDate).getTime();
                  const dateB = new Date(b.endDate).getTime();
                  // If end dates are equal, sort by deployment date or release order issuedAt (latest first)
                  if (dateB === dateA) {
                    const deployDateA = a.deployment?.deployedAt 
                      ? new Date(a.deployment.deployedAt).getTime() 
                      : (a.releaseOrder?.issuedAt ? new Date(a.releaseOrder.issuedAt).getTime() : 0);
                    const deployDateB = b.deployment?.deployedAt 
                      ? new Date(b.deployment.deployedAt).getTime() 
                      : (b.releaseOrder?.issuedAt ? new Date(b.releaseOrder.issuedAt).getTime() : 0);
                    if (deployDateB === deployDateA) {
                      return (b.releaseOrder?.id || 0) - (a.releaseOrder?.id || 0);
                    }
                    return deployDateB - deployDateA;
                  }
                  return dateB - dateA;
                })
                .map((item) => renderDeploymentItem(item, false))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Deploy Banner Dialog */}
      <Dialog open={deployDialogOpen} onOpenChange={setDeployDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 flex-shrink-0">
            <DialogTitle>Deploy Banner to Slot</DialogTitle>
          </DialogHeader>
          {selectedItem && (
            <>
              <div className="space-y-4 px-6 overflow-y-auto flex-1 min-h-0">
                <div className="space-y-2 text-sm">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-muted-foreground">Release Order</p>
                      <p className="font-medium">RO #{selectedItem.releaseOrder.id}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Work Order</p>
                      <p className="font-medium">{selectedItem.releaseOrder.workOrder?.customWorkOrderId || `WO #${selectedItem.releaseOrder.workOrderId}`}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Client</p>
                      <p className="font-medium">
                        {selectedItem.client?.name || selectedItem.workOrder?.contactName || `Client #${selectedItem.workOrder?.clientId}`}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Campaign Period</p>
                      <p className="font-medium">{selectedItem.startDate} → {selectedItem.endDate}</p>
                    </div>
                  </div>
                  
                  <div className="border rounded-md p-3 bg-muted/40">
                    <p className="text-muted-foreground mb-2">Slot Details</p>
                    <div className="space-y-1">
                      {selectedItem.slot ? (
                        <>
                          <p className="font-medium">
                            {selectedItem.slot.mediaType === 'website'
                              ? `Website • ${PAGE_LABELS[selectedItem.slot.pageType] ?? humanize(selectedItem.slot.pageType)}`
                              : humanize(selectedItem.slot.mediaType)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Position: {selectedItem.slot.position} • Dimensions: {selectedItem.slot.dimensions}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">Slot details not available</p>
                      )}
                    </div>
                  </div>

                  {selectedItem.bannerUrl && (
                    <div className="space-y-2">
                      <p className="text-muted-foreground">Banner Preview</p>
                      <div className="border rounded-md p-2 bg-muted/40">
                        <img
                          src={selectedItem.bannerUrl}
                          alt="Banner preview"
                          className="max-w-full h-auto rounded"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(selectedItem.bannerUrl, "_blank", "noopener")}
                          className="gap-2"
                        >
                          <Eye className="h-4 w-4" />
                          View Full Size
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const link = document.createElement('a');
                            link.href = selectedItem.bannerUrl;
                            link.download = `banner-${selectedItem.releaseOrder.id}-${selectedItem.id}.${selectedItem.bannerUrl.split('.').pop()}`;
                            link.click();
                          }}
                          className="gap-2"
                        >
                          <Download className="h-4 w-4" />
                          Download
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                    <p className="font-semibold">Deployment Information</p>
                    <p className="text-xs mt-1">
                      This will push the banner to the slot and make it live. Deployment logs will be maintained automatically.
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4 px-6 pb-6 border-t flex-shrink-0">
                <Button
                  variant="outline"
                  onClick={() => {
                    setDeployDialogOpen(false);
                    setSelectedItem(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    if (selectedItem.bannerUrl) {
                      deployBannerMutation.mutate({
                        releaseOrder: selectedItem.releaseOrder,
                        itemId: selectedItem.id,
                        bannerUrl: selectedItem.bannerUrl,
                      });
                    }
                  }}
                  disabled={deployBannerMutation.isPending || !selectedItem.bannerUrl}
                  className="gap-2"
                >
                  {deployBannerMutation.isPending ? (
                    <>
                      <Clock className="h-4 w-4 animate-spin" />
                      Deploying...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      Confirm Deploy
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

