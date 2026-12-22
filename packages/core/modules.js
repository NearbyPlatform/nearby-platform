export const MODULES = Object.freeze([
  ['logistics', 'Logistics', 'Send parcels, compare providers and track delivery', 'internal_preview'],
  ['market', 'Market', 'Shop from local merchants', 'coming_soon'],
  ['spaces', 'Spaces', 'Collect, drop off and store parcels', 'coming_soon'],
  ['transport', 'Transport', 'Move goods between cities', 'coming_soon'],
  ['mobility', 'Mobility', 'Connect riders and vehicle owners', 'coming_soon'],
  ['packaging', 'Packaging', 'Packing supplies and services', 'coming_soon'],
  ['fulfilment', 'Fulfilment', 'Storage, pick, pack and dispatch', 'coming_soon'],
  ['returns', 'Returns', 'Reverse collection and exchange', 'coming_soon'],
  ['business-tools', 'Business Tools', 'Partner workspaces and reporting', 'coming_soon'],
  ['protection', 'Protection', 'Connections to licensed protection providers', 'coming_soon'],
  ['autocare', 'AutoCare', 'Maintenance and repair partner services', 'coming_soon'],
  ['intelligence', 'Intelligence', 'Insights and network optimisation', 'coming_soon']
].map(([id, name, description, status]) => Object.freeze({ id, name, description, status })));

export const DEMO_ROLES = Object.freeze({
  customer: ['quote:create', 'booking:create', 'booking:read'],
  merchant: ['quote:create', 'booking:create', 'booking:read', 'partner:view'],
  rider: ['partner:view'],
  owner: ['partner:view'],
  outlet: ['partner:view'],
  carrier: ['partner:view'],
  transport_partner: ['partner:view'],
  administrator: ['admin:view']
});
export function can(role, permission) {
  return Object.hasOwn(DEMO_ROLES, role) && DEMO_ROLES[role].includes(permission);
}
