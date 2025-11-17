import { db } from "../db";
import { bookings, banners, workOrderItems, workOrders, deployments, slots } from "@shared/schema";
import { eq, and, lte, gte, lt } from "drizzle-orm";
import { notificationService } from "./notification";

class CronService {
  private intervals: NodeJS.Timeout[] = [];

  // Start all cron jobs
  start() {
    console.log("Starting cron jobs...");
    
    // Check for expiring campaigns every day at 9 AM
    this.scheduleExpiryCheck();
    
    // Check for expired campaigns every hour
    this.scheduleExpiredCampaignsCheck();
    
    // Send payment reminders every day at 10 AM
    this.schedulePaymentReminders();
  }

  // Stop all cron jobs
  stop() {
    console.log("Stopping cron jobs...");
    this.intervals.forEach(interval => clearInterval(interval));
    this.intervals = [];
  }

  // Check for campaigns expiring in 2 days
  private scheduleExpiryCheck() {
    // Run every 24 hours
    const interval = setInterval(async () => {
      try {
        await this.checkExpiringCampaigns();
      } catch (error) {
        console.error("Error in expiry check cron:", error);
      }
    }, 24 * 60 * 60 * 1000); // 24 hours

    this.intervals.push(interval);
    
    // Run immediately on start
    this.checkExpiringCampaigns();
  }

  // Check for expired campaigns
  private scheduleExpiredCampaignsCheck() {
    // Run every hour
    const interval = setInterval(async () => {
      try {
        await this.checkExpiredCampaigns();
      } catch (error) {
        console.error("Error in expired campaigns check:", error);
      }
    }, 60 * 60 * 1000); // 1 hour

    this.intervals.push(interval);
  }

  // Send payment reminders
  private schedulePaymentReminders() {
    // Run every 24 hours
    const interval = setInterval(async () => {
      try {
        await this.sendPaymentReminders();
      } catch (error) {
        console.error("Error in payment reminders cron:", error);
      }
    }, 24 * 60 * 60 * 1000); // 24 hours

    this.intervals.push(interval);
  }

  // Check for campaigns expiring in 2 days
  private async checkExpiringCampaigns() {
    try {
      const today = new Date();
      const twoDaysFromNow = new Date(today);
      twoDaysFromNow.setDate(today.getDate() + 2);

      const expiringBookings = await db
        .select({
          id: bookings.id,
          status: bookings.status,
          endDate: bookings.endDate,
        })
        .from(bookings)
        .where(
          and(
            eq(bookings.status, "active"),
            lte(bookings.endDate, twoDaysFromNow.toISOString().split('T')[0]),
            gte(bookings.endDate, today.toISOString().split('T')[0])
          )
        );

      console.log(`Found ${expiringBookings.length} campaigns expiring soon`);

      for (const booking of expiringBookings) {
        const endDate = new Date(booking.endDate);
        const daysLeft = Math.ceil((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        
        if (daysLeft <= 2 && daysLeft >= 0) {
          await notificationService.notifyExpiryReminder(booking.id, daysLeft);
        }
      }
    } catch (error) {
      console.error("Error checking expiring campaigns:", error);
    }
  }

  // Check and handle expired campaigns
  // This now handles work order items, bookings, banners, deployments, and slot availability
  private async checkExpiredCampaigns() {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      // Find all work order items that have expired (endDate < today)
      const expiredWorkOrderItems = await db
        .select()
        .from(workOrderItems)
        .where(lt(workOrderItems.endDate, todayStr));

      console.log(`Found ${expiredWorkOrderItems.length} expired work order items`);

      const expiredCount = {
        bookings: 0,
        banners: 0,
        deployments: 0,
        slots: 0,
      };

      // Process each expired work order item
      for (const item of expiredWorkOrderItems) {
        // Get the work order
        const wo = await db
          .select()
          .from(workOrders)
          .where(eq(workOrders.customWorkOrderId, item.customWorkOrderId))
          .limit(1);

        if (wo.length === 0) continue;

        // Find bookings related to this work order (by customWorkOrderId)
        const relatedBookings = await db
          .select()
          .from(bookings)
          .where(eq(bookings.customWorkOrderId, item.customWorkOrderId));

        // Update bookings to expired status
        for (const booking of relatedBookings) {
          if (booking.status !== "expired" && booking.status !== "rejected") {
            await db
              .update(bookings)
              .set({ 
                status: "expired",
                updatedAt: new Date()
              })
              .where(eq(bookings.id, booking.id));
            expiredCount.bookings++;
          }
        }

        // Find banners related to these bookings
        for (const booking of relatedBookings) {
          const relatedBanners = await db
            .select()
            .from(banners)
            .where(eq(banners.bookingId, booking.id));

          // Update banners to expired status
          for (const banner of relatedBanners) {
            if (banner.status !== "expired") {
              await db
                .update(banners)
                .set({ status: "expired" })
                .where(eq(banners.id, banner.id));
              expiredCount.banners++;
            }
          }
        }

        // Find deployments related to this work order item
        const relatedDeployments = await db
          .select()
          .from(deployments)
          .where(eq(deployments.workOrderItemId, item.id));

        // Update deployments to expired status
        for (const deployment of relatedDeployments) {
          if (deployment.status !== "expired") {
            await db
              .update(deployments)
              .set({ 
                status: "expired",
                removedAt: new Date()
              })
              .where(eq(deployments.id, deployment.id));
            expiredCount.deployments++;
          }
        }

        // Make slots available again if they're not blocked
        if (item.customSlotId) {
          const slot = await db
            .select()
            .from(slots)
            .where(eq(slots.slotId, item.customSlotId))
            .limit(1);

          if (slot.length > 0 && !slot[0].isBlocked && slot[0].status !== "available") {
            // Check if there are any other active bookings for this slot
            const otherItems = await db
              .select()
              .from(workOrderItems)
              .where(
                and(
                  eq(workOrderItems.customSlotId, item.customSlotId),
                  gte(workOrderItems.endDate, todayStr)
                )
              );

            // Only make available if no other active bookings exist
            if (otherItems.length === 0) {
              await db
                .update(slots)
                .set({ status: "available" })
                .where(eq(slots.id, slot[0].id));
              expiredCount.slots++;
            }
          }
        }
      }

      console.log(`Auto-expiry completed:`, expiredCount);
    } catch (error) {
      console.error("Error checking expired campaigns:", error);
    }
  }

  // Send payment reminders for pending payments
  private async sendPaymentReminders() {
    try {
      const pendingPaymentBookings = await db
        .select({
          id: bookings.id,
          status: bookings.status,
        })
        .from(bookings)
        .where(eq(bookings.status, "pending_payment"));

      console.log(`Found ${pendingPaymentBookings.length} bookings with pending payments`);

      for (const booking of pendingPaymentBookings) {
        await notificationService.notifyPaymentReminder(booking.id);
      }
    } catch (error) {
      console.error("Error sending payment reminders:", error);
    }
  }
}

export const cronService = new CronService();
