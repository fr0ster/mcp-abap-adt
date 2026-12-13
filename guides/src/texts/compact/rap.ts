/** The handwritten text of a compact tool hint: what is particular to its group. */
export const rapText = `Object types: \`BEHAVIOR_DEFINITION\`, \`BEHAVIOR_IMPLEMENTATION\`, \`SERVICE_DEFINITION\`,
\`SERVICE_BINDING\`.

A RAP business object is a chain: the CDS views, the behavior definition on the root view, its
behavior implementation class, a service definition that exposes the views, and a service binding
that publishes the service. Activate the related objects together, in one activation.

Before a service binding: its service definition must be active; list the binding types and
validate the binding.

Pitfalls: a change of a view's fields breaks the behavior definition until both are activated; a
binding is published only once activated.
`;
