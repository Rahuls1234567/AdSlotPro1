import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Redirect } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Booking, Slot } from "@shared/schema";
import { useAuth } from "@/lib/auth-context";

const PAYABLE_STATUSES = new Set<Booking["status"]>(["pending_payment", "pending_deployment"]);
const ACTIVE_STATUSES = new Set<Booking["status"]>(["approved", "pending_deployment", "pending_payment", "active"]);
const COMPLETED_STATUSES = new Set<Booking["status"]>(["approved", "pending_deployment", "pending_payment", "active"]);

function formatCurrency(amount: number | string | null | undefined) {
  const value = Number(amount ?? 0);
  if (Number.isNaN(value)) return "₹0";
  return `₹${value.toLocaleString()}`;
}

function humanize(value?: string | null) {
  if (!value) return "—";
  return value.replace(/[-_]/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

export default function RevenuePage() {
  const { user } = useAuth();

  if (!user) {
    return <Redirect to="/login" />;
  }

  // Restrict to manager for now; other roles bounce to dashboard.
  if (user.role !== "manager") {
    return <Redirect to="/" />;
  }

  const { data: bookings = [], isLoading: bookingsLoading } = useQuery<Booking[]>({
    queryKey: ["/api/bookings"],
  });

  const { data: slots = [], isLoading: slotsLoading } = useQuery<Slot[]>({
    queryKey: ["/api/slots"],
  });

  const { data: workOrders = [], isLoading: workOrdersLoading } = useQuery<Array<{ workOrder: any; items: any[] }>>({
    queryKey: ["/api/work-orders"],
  });

  const { data: releaseOrders = [], isLoading: releaseOrdersLoading } = useQuery<Array<{ releaseOrder: any; items: any[]; workOrder?: any; client?: any }>>({
    queryKey: ["/api/release-orders"],
  });

  const { data: invoices = [], isLoading: invoicesLoading } = useQuery<any[]>({
    queryKey: ["/api/invoices"],
  });

  // Create a map of slots by customSlotId for quick lookup
  const slotMap = useMemo(() => {
    const map = new Map<string, Slot>();
    slots.forEach((slot) => {
      if (slot.slotId) {
        map.set(slot.slotId, slot);
      }
    });
    return map;
  }, [slots]);

  // Create a map of work orders by customWorkOrderId for quick lookup
  const workOrderMap = useMemo(() => {
    const map = new Map();
    workOrders.forEach((wo) => {
      if (wo.workOrder?.customWorkOrderId) {
        map.set(wo.workOrder.customWorkOrderId, wo.workOrder);
      }
    });
    return map;
  }, [workOrders]);

  // Enrich bookings with slot and work order data
  const enrichedBookings = useMemo(() => {
    return bookings.map((booking) => {
      const slot = booking.customSlotId ? slotMap.get(booking.customSlotId) : undefined;
      const workOrder = booking.customWorkOrderId 
        ? workOrderMap.get(booking.customWorkOrderId)
        : undefined;
      
      return {
        ...booking,
        slot,
        workOrder,
      };
    });
  }, [bookings, slotMap, workOrderMap]);

  // Calculate real revenue metrics from work orders, release orders, and invoices
  const metrics = useMemo(() => {
    // Total revenue from all work orders (quoted, client_accepted, paid, active)
    const totalWorkOrderRevenue = workOrders
      .filter(({ workOrder }) => {
        const status = workOrder.status;
        return status === "quoted" || status === "client_accepted" || status === "paid" || status === "active";
      })
      .reduce((sum, { workOrder }) => sum + Number(workOrder.totalAmount ?? 0), 0);

    // Paid revenue from invoices (completed invoices)
    const paidRevenue = invoices
      .filter((inv) => inv.status === "completed")
      .reduce((sum, inv) => sum + Number(inv.amount ?? 0), 0);

    // Also check release orders with completed payment status
    const roPaidRevenue = releaseOrders
      .filter((ro) => ro.releaseOrder?.paymentStatus === "completed")
      .reduce((sum, ro) => {
        const wo = ro.workOrder || workOrders.find((w) => 
          w.workOrder?.customWorkOrderId === ro.releaseOrder?.customWorkOrderId
        )?.workOrder;
        return sum + Number(wo?.totalAmount ?? 0);
      }, 0);

    // Use the higher of the two (invoices or RO payments) as actual paid
    const actualPaidRevenue = Math.max(paidRevenue, roPaidRevenue);

    // Total invoice amounts (all invoices)
    const totalInvoiceAmount = invoices.reduce((sum, inv) => sum + Number(inv.amount ?? 0), 0);

    // Pending revenue = total work order revenue - paid revenue
    const pendingRevenue = totalWorkOrderRevenue - actualPaidRevenue;

    // Active campaigns = release orders that are accepted, ready_for_it, ready_for_material, or deployed
    const activeCampaigns = releaseOrders.filter((ro) => {
      const status = ro.releaseOrder?.status;
      return status === "accepted" || 
             status === "ready_for_it" || 
             status === "ready_for_material" || 
             status === "deployed";
    }).length;

    // Average deal value = total revenue / number of work orders
    const totalWorkOrders = workOrders.filter(({ workOrder }) => {
      const status = workOrder.status;
      return status === "quoted" || status === "client_accepted" || status === "paid" || status === "active";
    }).length;
    const averageDeal = totalWorkOrders > 0 ? totalWorkOrderRevenue / totalWorkOrders : 0;

    return {
      totalRevenue: totalWorkOrderRevenue,
      paidRevenue: actualPaidRevenue,
      pendingRevenue: pendingRevenue > 0 ? pendingRevenue : 0,
      activeCampaigns,
      averageDeal,
      totalWorkOrders,
    };
  }, [workOrders, releaseOrders, invoices]);

  const isLoading = bookingsLoading || slotsLoading || workOrdersLoading || releaseOrdersLoading || invoicesLoading;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Revenue Overview</h1>
        <p className="text-muted-foreground">
          Track campaign earnings, outstanding payments, and booking performance.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
            <CardDescription>From all work orders</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-6 w-32" />
            ) : (
              <div className="text-2xl font-semibold">{formatCurrency(metrics.totalRevenue)}</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Paid Revenue</CardTitle>
            <CardDescription>Received payments</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-6 w-24" />
            ) : (
              <div className="text-2xl font-semibold text-green-600">
                {formatCurrency(metrics.paidRevenue)}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Pending Payment</CardTitle>
            <CardDescription>Awaiting settlement</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-6 w-24" />
            ) : (
              <div className="text-2xl font-semibold text-orange-600">
                {formatCurrency(metrics.pendingRevenue)}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Active Campaigns</CardTitle>
            <CardDescription>Running or scheduled</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-6 w-10" />
            ) : (
              <div className="text-2xl font-semibold text-emerald-600">{metrics.activeCampaigns}</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Bookings</CardTitle>
          <CardDescription>Ordered by most recent updates.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : enrichedBookings.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No bookings recorded yet.
            </p>
          ) : (
            <ScrollArea className="w-full">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Booking ID</TableHead>
                    <TableHead>Work Order</TableHead>
                    <TableHead>Media</TableHead>
                    <TableHead>Slot Details</TableHead>
                    <TableHead>Schedule</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {enrichedBookings
                    .slice()
                    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                    .map((booking) => {
                      const slot = booking.slot;
                      const workOrder = booking.workOrder;
                      const media = slot?.mediaType ?? (booking.customSlotId ? "Unknown" : "—");
                      const page =
                        slot?.mediaType === "website"
                          ? humanize(slot?.pageType)
                          : "";
                      const status = humanize(booking.status);
                      const amount = formatCurrency(booking.totalAmount);
                      const schedule = `${new Date(booking.startDate).toLocaleDateString()} → ${new Date(
                        booking.endDate
                      ).toLocaleDateString()}`;

                      return (
                        <TableRow key={booking.id}>
                          <TableCell>
                            <div className="font-medium">#{booking.id}</div>
                            {booking.customSlotId && (
                              <div className="text-xs text-muted-foreground font-mono">
                                {booking.customSlotId}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {workOrder ? (
                              <div className="font-medium text-sm">
                                {workOrder.customWorkOrderId || `WO #${workOrder.id}`}
                              </div>
                            ) : booking.customWorkOrderId ? (
                              <div className="text-xs text-muted-foreground">
                                {booking.customWorkOrderId}
                              </div>
                            ) : (
                              <div className="text-xs text-muted-foreground">—</div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium capitalize">{media}</span>
                              {page && <span className="text-xs text-muted-foreground">{page}</span>}
                            </div>
                          </TableCell>
                          <TableCell>
                            {slot ? (
                              <div className="text-xs">
                                <div className="font-medium">{humanize(slot.position)}</div>
                                <div className="text-muted-foreground">{slot.dimensions}</div>
                              </div>
                            ) : booking.customSlotId ? (
                              <div className="text-xs text-muted-foreground">Slot details unavailable</div>
                            ) : (
                              <div className="text-xs text-muted-foreground">—</div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">{schedule}</div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                PAYABLE_STATUSES.has(booking.status)
                                  ? "destructive"
                                  : ACTIVE_STATUSES.has(booking.status)
                                    ? "secondary"
                                    : "outline"
                              }
                            >
                              {status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-semibold">{amount}</TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

