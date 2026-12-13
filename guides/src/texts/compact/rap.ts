/** The handwritten text of a compact tool hint: what is particular to its group. */
export const rapText = `Object types: \`BEHAVIOR_DEFINITION\`, \`BEHAVIOR_IMPLEMENTATION\`, \`SERVICE_DEFINITION\`,
\`SERVICE_BINDING\`.

A RAP business object is a chain: the CDS views, the behavior definition on the root view, its
behavior implementation class, a service definition that exposes the views, and a service binding
for the service. Activate the related objects together, in one activation.

Before a service binding: its service definition must be active; list the binding types and
validate the binding.

Activation does not publish: a binding's service is published by the update of \`SERVICE_BINDING\`
with \`desired_publication_state\` \`published\`, once the binding is active.

Pitfalls: a change of a view's fields breaks the behavior definition until both are activated.
`;
