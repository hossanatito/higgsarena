CREATE INDEX "app_rate_limit_window_idx" ON "app_rate_limit" USING btree ("window_start");--> statement-breakpoint
CREATE INDEX "generation_org_created_idx" ON "generation" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "generation_due_idx" ON "generation" USING btree ("next_poll_at") WHERE "generation"."status" in ('submitting', 'queued', 'in_progress');--> statement-breakpoint
CREATE INDEX "webhook_event_received_idx" ON "webhook_event" USING btree ("received_at");