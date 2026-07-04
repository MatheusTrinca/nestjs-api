export class ProductSlugAlreadyExistsError extends Error {
  constructor(slug: string) {
    super(`Product with slug "${slug}" already exists.`);
  }
}

export class ProductOwnershipError extends Error {
  constructor() {
    super('You are not allowed to modify this product.');
  }
}
