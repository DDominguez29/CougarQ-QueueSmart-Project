export interface NotificationEntry {
  userId: string;
  queueEntryId: string;
  serviceName: string;
}

export type ServiceNotificationType = 'in_service' | 'service_completed';

export interface NotificationItem extends NotificationEntry {
  id: string;
  type: 'joined' | 'near_turn' | ServiceNotificationType;
  message: string;
  createdAt: string;
}

export function serviceNotificationMessage(type: ServiceNotificationType, serviceName: string): string {
  return type === 'in_service'
    ? `Your visit for ${serviceName} is now in service. Please follow the bookstore staff’s instructions.`
    : `Your visit for ${serviceName} is complete. You can view it in History.`;
}
