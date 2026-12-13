/** The handwritten text of a guide: its order of steps and its pitfalls. */
export const rapText = `A RAP business object is a chain: the CDS views, the behavior definition on the root view, its
behavior implementation class, a service definition that exposes the views, and a service binding
that publishes the service.

Create and activate in that order. Before a service binding: list the binding types, validate the
binding, and make sure its service definition is active. Activate a behavior definition together
with its implementation class.

Pitfalls: a change of a view's fields breaks the behavior definition until both are activated; a
binding is published only once activated.
`;
