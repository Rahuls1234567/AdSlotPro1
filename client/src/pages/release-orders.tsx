import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { useMemo } from "react";

// Component to calculate and display payment status for a work order
function PaymentStatusBadge({ releaseOrder, workOrderId }: { releaseOrder: any; workOrderId?: string }) {
  const customWorkOrderId = workOrderId || releaseOrder.customWorkOrderId || releaseOrder.workOrder?.customWorkOrderId;
  
  // Fetch installments if payment mode is installment
  const { data: installments = [] } = useQuery<Array<{ id: number; amount: string; dueDate: string; status: string }>>({
    queryKey: customWorkOrderId ? [`/api/installments/work-order/${customWorkOrderId}`] : [],
    enabled: !!customWorkOrderId,
  });

  // Fetch work order to check payment mode
  const { data: workOrderData } = useQuery<{ workOrder: any; items: any[] }>({
    queryKey: customWorkOrderId ? [`/api/work-orders/${customWorkOrderId}`] : [],
    enabled: !!customWorkOrderId,
  });

  const paymentMode = workOrderData?.workOrder?.paymentMode;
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

export default function ReleaseOrdersPage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { data = [], isLoading } = useQuery<Array<{ releaseOrder: any; items: any[]; workOrder?: any }>>({
    queryKey: ["/api/release-orders"],
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Release Orders</h1>
        <p className="text-muted-foreground">Complete list of advertising campaigns</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Release Orders</CardTitle>
          <CardDescription>Complete list of advertising campaigns</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : data.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No release orders yet</p>
          ) : (
            <div className="space-y-2">
              {data.map(({ releaseOrder, items }) => (
                <Card key={releaseOrder.id} className="hover:shadow-sm transition cursor-pointer" onClick={() => navigate(`/release-orders/${releaseOrder.customRoNumber || releaseOrder.id}`)}>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle>
                        Release Order {releaseOrder.customRoNumber || `#${releaseOrder.id}`}
                      </CardTitle>
                      <CardDescription>
                        <div className="text-sm font-medium text-foreground">
                          Work Order: {releaseOrder.customWorkOrderId || releaseOrder.workOrder?.customWorkOrderId || 'N/A'}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {new Date(releaseOrder.issuedAt).toLocaleString()}
                        </div>
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={releaseOrder.status === 'deployed' ? 'default' : 'secondary'}>
                        {String(releaseOrder.status).replace(/_/g, ' ')}
                      </Badge>
                      <PaymentStatusBadge 
                        releaseOrder={releaseOrder} 
                        workOrderId={releaseOrder.customWorkOrderId || releaseOrder.workOrder?.customWorkOrderId}
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-sm text-muted-foreground">Click to view details</div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}


