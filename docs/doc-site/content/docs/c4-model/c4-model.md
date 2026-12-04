---
title: "Software Architecture"
linkTitle: "Software architecture model"
---

{{< cards >}}
  {{< card link="#introduction" title="Learn" icon="document-text" subtitle="A quick introduction to how the project models the software architecture" >}}
  {{< card link="/cdsp/architecture/" title="Explore further" icon="document-text" subtitle="Explore an interactive C4 Model of the CDSP software architecture" >}}
{{< /cards >}}

## Introduction
### Visualisation model
CDSP uses the [C4 model](https://c4model.com/) for visualising the software architecture. C4 was adopted as it is easy to learn, developer friendly and is intended to be readable by the widest possible audience.

If you are not familiar with the C4 model 5-10 minutes spent reading the landing page of the [C4 website](https://c4model.com/) will quickly get you up to speed on what you need to know.

Briefly, C4 is an abstraction-first approach to diagramming architectures. A hierarchy of abstractions are used to describe the static structure of a system: *software systems*, *containers*, *components*, and *code*. Each of which can be visualised with a hierarchy of corresponding diagrams: *system context*, *containers*, *components*, and *code*.

![Hierarchy of C4 Model static diagrams](https://c4model.com/images/c4-static.png "Hierarchy of C4 Model static diagrams (C4 website)")

Note: The C4 Model predates Docker and defines a different meaning to the term *container*. In C4 a container represents an application or data store.

#### Representation
The CDSP C4 model is maintained as an architecture-as-code textual model using Structurizr DSL. An interactive graphical representation of the model is integrated into this documentation site as a web minisite which can be found [here](/cdsp/architecture/). A modal dialog introducing the site navigation is displayed when the site is first entered or with the keyboard shortcut `?`


Automation note: The graphical minisite is automatically generated from the textual model using the Structurizr tooling when ever the model changes.