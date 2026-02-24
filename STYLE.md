## 1. General Principles

- Prioritize readability and maintainability.
- Keep functions small and focused.
- Avoid unnecessary abstraction.
- Separate UI, business logic, and data access.
- Follow RESTful API design principles.

## 2. Frontend

### Naming

- Components use PascalCase.
- Variables and functions use camelCase.
- Constants use UPPER_SNAKE_CASE.
- Interfaces and types use PascalCase.

### Structure

- One component per file.
- API calls must be placed in a `services` directory.
- Business logic should not be inside UI components.
- Avoid deep prop drilling; extract reusable logic into hooks when needed.

### Formatting

- Prettier is required.
- Two-space indentation.
- Maximum line length: 100 characters.

## 3. Backend

### Architecture

- Controllers handle request and response only.
- Services contain business logic.
- Repositories handle database access.
- Use plural nouns for endpoints.

### Naming

- Classes use PascalCase.
- Methods and variables use camelCase.
- Follow standard Java conventions.

### Formatting

- Four-space indentation.
- No wildcard imports.

## 4. Database

- Use singular table names.
- Primary key should be `id`.
- Foreign keys should follow the pattern `entity_id`.
- Use `created_at` and `updated_at` for timestamps.

## 5. Security

- Never log API tokens or secrets.
- Store secrets in environment variables.
- Validate all external API responses.

## 6. Git Workflow

- No direct commits to `main`.
- Use feature branches.
- Use conventional commit prefixes such as `feat`, `fix`, and `refactor`.

## 7. Testing

- Test backend service logic.
- Test frontend rendering and API handling.
- Include edge cases such as invalid tokens and empty responses.
