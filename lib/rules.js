export const STATUS_FLOW = {
  'Booked': ['Picked up', 'Exception'],
  'Pending': [],
  'Assigned': ['In Transit'],
  'In Transit': ['Delivered'],
  'Picked up': ['In transit', 'Exception'],
  'In transit': ['Out for delivery', 'Exception'],
  'Out for delivery': ['Delivered', 'Exception'],
  'Exception': ['In transit', 'Out for delivery'],
  'Delivered': [],
  'Cancelled': [],
};
export const ISSUE_TYPES = ['Shipping failure', 'Wrong goods'];
export const validId = id => /^\d{1,10}$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647;
export const SHIPMENT_FIELDS = [
  'sender_name', 'sender_phone', 'sender_address',
  'recipient_name', 'recipient_phone', 'recipient_address',
  'origin', 'destination', 'description',
];
export const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

export function bookingData(form) {
  const data = Object.fromEntries(SHIPMENT_FIELDS.map(field => [field, String(form.get(field) || '').trim()]));
  const weightText = String(form.get('weight') || '').trim();
  const weight = Number(weightText);
  const service = String(form.get('service') || '');
  const validPhone = phone => /^[+\d ()-]{7,25}$/.test(phone) && (phone.match(/\d/g) || []).length >= 7;

  const invalidFields = Object.values(data).some(value => !value || value.length > 200);
  const invalidPhone = !validPhone(data.sender_phone) || !validPhone(data.recipient_phone);
  const invalidWeight = !weightText || !Number.isFinite(weight) || weight < 0.1 || weight > 70;
  const invalidService = !['Standard', 'Express'].includes(service);
  if (invalidFields || invalidPhone || invalidWeight || invalidService) return null;

  return { ...data, weight, service };
}
