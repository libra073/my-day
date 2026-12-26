import api from './api';

const post = (endpoint, body = {}) => api.request(endpoint, { method: 'POST', body: JSON.stringify(body) });
const patch = (endpoint, body = {}) => api.request(endpoint, { method: 'PATCH', body: JSON.stringify(body) });

const query = (params = {}) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const revenueApi = {
  packages: (all = false) => api.request(`/api/revenue/packages${all ? '?all=1' : ''}`),
  createPackage: (body) => post('/api/revenue/packages', body),
  updatePackage: (id, body) => patch(`/api/revenue/packages/${id}`, body),

  paymentInstructions: () => api.request('/api/revenue/payment-instructions'),
  updatePaymentInstructions: (body) => patch('/api/revenue/payment-instructions', body),

  paymentRequests: (filters = {}) => api.request(`/api/revenue/payment-requests${query(filters)}`),
  createPaymentRequest: (body) => post('/api/revenue/payment-requests', body),
  paymentRequest: (id) => api.request(`/api/revenue/payment-requests/${id}`),
  submitReference: (id, body) => post(`/api/revenue/payment-requests/${id}/submit-reference`, body),
  cancelPaymentRequest: (id) => post(`/api/revenue/payment-requests/${id}/cancel`),
  reviewPaymentRequest: (id, body) => post(`/api/revenue/payment-requests/${id}/review`, body),

  subscriptions: (filters = {}) => api.request(`/api/revenue/subscriptions${query(filters)}`),
  extendSubscription: (id, body) => post(`/api/revenue/subscriptions/${id}/extend`, body),
  cancelSubscription: (id, body) => post(`/api/revenue/subscriptions/${id}/cancel`, body),

  featured: (status) => api.request(`/api/revenue/featured${query({ status })}`),
  publicFeatured: (params = {}) => api.request(`/api/revenue/public/featured${query(params)}`),
  updateFeatured: (id, body) => patch(`/api/revenue/featured/${id}`, body),

  campaigns: (status) => api.request(`/api/revenue/campaigns${query({ status })}`),
  publicCampaigns: (params = {}) => api.request(`/api/revenue/public/campaigns${query(params)}`),
  createCampaign: (body) => post('/api/revenue/campaigns', body),
  updateCampaign: (id, body) => patch(`/api/revenue/campaigns/${id}`, body),

  dashboard: (filters = {}) => api.request(`/api/revenue/dashboard${query(filters)}`),
  audit: (limit = 100) => api.request(`/api/revenue/audit${query({ limit })}`),

  my: () => api.request('/api/revenue/my'),
  markNotificationRead: (id) => post(`/api/revenue/notifications/${id}/read`),
  markAllNotificationsRead: () => post('/api/revenue/notifications/read-all'),
};
