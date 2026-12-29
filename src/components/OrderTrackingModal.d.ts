import type { ComponentType } from 'react';

export interface OrderTrackingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialToken?: string;
}

declare const OrderTrackingModal: ComponentType<OrderTrackingModalProps>;
export default OrderTrackingModal;

