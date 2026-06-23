export class ProductSlugAlreadyExistsError extends Error {
  constructor(slug: string) {
    super(`Product with slug "${slug}" already exists.`);
  }
}

export class ProductNotFoundError extends Error {
  constructor(slug: string) {
    super(`Product with slug "${slug}" not found.`);
  }
}
