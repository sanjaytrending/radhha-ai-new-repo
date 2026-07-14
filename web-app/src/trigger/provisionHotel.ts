import { task } from "@trigger.dev/sdk";
import { ProvisioningService } from "../lib/whitelabel/provisioning";

export const provisionHotelTask = task({
  id: "provision-hotel",
  retry: {
    maxAttempts: 5,
    factor: 1.8,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 60000,
    randomize: false,
  },
  run: async (payload: {
    name: string;
    address?: string;
    region_code?: string;
    agency_id?: string;
    template_id?: string;
    admin_email?: string;
    admin_password?: string;
    room_count?: number;
  }) => {
    const result = await ProvisioningService.startProvisioning(payload);
    return result;
  },
});

export const checkProvisioningStatus = task({
  id: "check-provisioning-status",
  run: async (payload: { jobId: string }) => {
    const status = await ProvisioningService.getProvisioningStatus(payload.jobId);
    return status;
  },
});
