// Presentation only. Database grants and transition rules remain authoritative.
const operationLabels={
  customer:['Sender desk','Confirm parcel ready','Confirm the parcel is packed and ready for collection.'],
  merchant:['Fulfilment desk','Confirm order ready','Confirm the order is packed and ready for collection.'],
  rider:['Dispatch board','Confirm collection','Collect and deliver only after the required handoffs.'],
  owner:['Fleet readiness','Confirm vehicle ready','Confirm vehicle capacity and readiness for this test shipment.'],
  outlet:['Hub custody desk','Confirm hub receipt','Record receipt of the assigned parcel.'],
  carrier:['Carrier assignment','Accept shipment','Accept this shipment into the carrier’s test operation.'],
  transport_partner:['Linehaul manifests','Confirm manifest','Confirm the interstate manifest. After hub receipt, confirm arrival.'],
  administrator:['Operations oversight','Review completed shipment','Review the recorded journey after delivery.']
};
const taskNames={customer:'Sender readiness',merchant:'Order readiness',owner:'Vehicle readiness',carrier:'Carrier accepted',transport_partner:'Interstate linehaul',administrator:'Admin review'};
export function operationView(role,record){
  const [title,action,description]=operationLabels[role]||operationLabels.customer;
  const task=record?.ownTask;
  const handoff={booked:'Confirm collection',picked_up:'Confirm hub receipt',in_transit:'Confirm delivery'}[record?.status];
  const ready=task?task.actionAllowed===true:record?.handoffAllowed===true;
  const done=task?task.step===task.maxStep:record?.status==='delivered'||(role==='outlet'&&record?.status==='in_transit');
  const tasks=Array.isArray(record?.tasks)?record.tasks:[];
  const complete=tasks.filter(t=>t.step===t.maxStep).length;
  const custody={booked:0,picked_up:1,in_transit:2,delivered:3}[record?.status]??0;
  const completedSteps=tasks.reduce((n,t)=>n+t.step,0)+custody;
  const totalSteps=tasks.reduce((n,t)=>n+t.maxStep,0)+3;
  return {title,action:task?(role==='transport_partner'&&task.step===1?'Confirm linehaul arrival':action):handoff,
    description,ready,done,complete,completedSteps,totalSteps,
    taskNames,waiting:role==='administrator'?'Waiting for confirmed delivery.':role==='transport_partner'?'Waiting for fleet/carrier readiness or hub receipt.':'Waiting for the preceding participant.'};
}
export function operationTitle(role){return operationLabels[role]?.[0]||'Connected operations';}
