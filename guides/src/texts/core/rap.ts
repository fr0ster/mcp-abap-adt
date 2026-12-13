/** The handwritten text of a tool hint: what is particular to its group. */
export const rapText = `A RAP business object is a chain: the CDS views, the behavior definition on the root view, its
behavior implementation class, a service definition that exposes the views, and a service binding
for the service.

Create them in that order. Activate the related objects together, in one activation: the group
activation finds the order from their dependencies. Before a service binding: list the binding
types and validate the binding.

Activation does not publish: a binding's service is published by updating the binding with the
publication state \`published\`, once the binding is active.

Pitfalls: a change of a view's fields breaks the behavior definition until both are activated.
`;
