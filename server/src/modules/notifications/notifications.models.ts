export interface NotificationEntry {
  userId: string;
  queueEntryId: string;
  serviceName: string;
}

export type ServiceNotificationType = 'in_service' | 'service_completed' | 'removed';

export interface NotificationItem extends NotificationEntry {
  id: string;
  type: 'joined' | 'near_turn' | ServiceNotificationType;
  message: string;
  createdAt: string;
}

export function serviceNotificationMessage(type: ServiceNotificationType, serviceName: string): string {
  if (type === 'in_service') {
    return `Your visit for ${serviceName} is now in service. Please follow the bookstore staff’s instructions.`;
  }
  if (type === 'removed') {
    return `Bookstore staff removed you from the ${serviceName} queue. You can join again from Join Queue.`;
  }
  return `Your visit for ${serviceName} is complete. You can view it in History.`;
}
