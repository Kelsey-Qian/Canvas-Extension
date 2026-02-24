# Research Report

## Canvas-LMS Open Source Codebase

### Summary of Work
I researched the existing Canvas code base in order to understand the functionality and codebase used so we can better understand what we are developing. In this document, I detail my findings pertaining to the frontend, backend, database, and API of canvas, as well as links to relevant documents for specific information that was too long to write here.

### Motivation
Since we will be implementing the exisitng Canvas features into our program, we decided that it is important to understand how Canvas functions in order to get a better idea of what we are working with. By researching the existing open source codebase, I can get an understanding of the languages they work with, the frontend and backend features, database schemas, and API guidelines, in order to guide the development of our program.

### Time Spent
Canvas has a large github repository which was what I primarily spent my time digging through, especially their documentation.

**Total Time Spent: 3 hours 30 minutes**

### Results
Frontend - The Canvas frontend uses a mix of modern typescript and react components, and legacy Embedded Ruby (ERB) components [^1]. We can reference this document for our frontend logic on certain components, but we should not take their hybrid approach and instead focus on React. The ERB components are particularly imporant for us to avoid since we are using Spring Boot and Java for our backend.

Backend - Their backend is developed nearly entirely with Ruby on Rails [^2]. Their Ruby models for the program can be found in [^3]. Since we are not using Ruby, these models are extremely large and we wouldn't have time to dig through all of them. I would instead suggest primarily using API calls for our backend logic. If anything seems particularly unclear, however, this document can provide a reference as to how certain componenets operate.

Database - Canvas also uses SQL for their database, albiet **PostgresSQL instead of mySQL**, which is good to be aware of. Their public database files are in [^4], which contains hundreds of schemas that we should be aware of such as courses and user for reference. On the other hand, these files would take time that we don't have to sift through, so I would recommend locating the schemas located on [^5] instead, and resorting to [^4] if we need extra information on implementation.

API - Canvas uses a REST API and provides a master document [^5] for using it that specifies it's schema formats, authentification protocols, and policy. In this document, the specifics of each type of canvas object is found by clicking the Data Services -> Live Events -> Canvas buttons on the sidebar, which provide example payloads, schema, and explations for everything from courses to modules. You can also generate Canvas's OpenAPI 3.0 Specification by using 'bundle exec rake doc:openapi' from the command line, and view and interact with it using Postman [^6].

**Overall Conclusions** - Sifting through the existing codebase was good for providing reference documentation and gaining an understanding of how the existing application operates, but Canvas is large and bloated, utilizing a mix of modern and legacy components that we need to be aware of. I have concluded that we should focus on creating our application using the provided API, referring to the documentations below only when neccessary due to our time constraints.

### Sources
- https://github.com/instructure/canvas-lms/tree/master/ui - [^1]

- https://github.com/instructure/canvas-lms/tree/master/app - [^2]

- https://github.com/instructure/canvas-lms/tree/master/app/models - [^3]

- https://github.com/instructure/canvas-lms/tree/master/db/migrate - [^4]

- https://canvas.instructure.com/doc/api/ - [^5]

[^1]: https://github.com/instructure/canvas-lms/tree/master/ui
[^2]: https://github.com/instructure/canvas-lms/tree/master/app
[^3]: https://github.com/instructure/canvas-lms/tree/master/app/models
[^4]: https://github.com/instructure/canvas-lms/tree/master/db/migrate
[^5]: https://canvas.instructure.com/doc/api/
