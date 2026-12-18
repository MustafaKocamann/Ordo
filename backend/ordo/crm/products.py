"""Products: models, rules, queries and routes."""

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, StrictBool, field_validator
from sqlalchemy import Connection, insert, select, update

from ordo import db, errors, settings
from ordo.auth import CurrentUser, changed, created
from ordo.crm.deals import money_cents
from ordo.crm.organizations import name_key
from ordo.crm.tables import author_name, billing_lines, products
from ordo.errors import Text, required, validated

router = APIRouter(prefix="/products")

NAME_TAKEN = "A product with this name already exists"


class ProductIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    name: Text = None
    description: Text = None
    unit_price_cents: int | None = None
    archived: StrictBool = False

    @field_validator("name")
    @classmethod
    def _name(cls, v):
        return required(v, "Enter a name")

    @field_validator("unit_price_cents", mode="before")
    @classmethod
    def _price(cls, v):
        if v is None or v == "":
            raise ValueError("Enter a unit price")
        return money_cents(v)

    def columns(self) -> dict:
        """The values to store: archived as 0 or 1, and the name's key for the uniqueness rule."""
        return {
            **self.model_dump(),
            "archived": int(self.archived),
            "name_key": name_key(validated(self.name)),
        }


def _check_name(conn: Connection, name: str, own_id: int | None = None) -> None:
    q = select(products.c.id).where(products.c.name_key == name_key(name))
    if own_id is not None:
        q = q.where(products.c.id != own_id)
    if conn.execute(q).first():
        raise errors.conflict("name", NAME_TAKEN)


def _out(row) -> dict:
    out = dict(row._mapping)
    out.pop("name_key", None)
    out["archived"] = bool(out["archived"])
    return out


def _get(conn: Connection, product_id: int) -> dict:
    row = conn.execute(
        select(products, author_name(products)).where(products.c.id == product_id)
    ).first()
    if row is None:
        raise errors.not_found("product")
    return _out(row)


@router.get("")
def list_products():
    q = select(
        products.c.id,
        products.c.name,
        products.c.description,
        products.c.unit_price_cents,
        products.c.archived,
    ).order_by(products.c.name_key)
    with db.engine().connect() as conn:
        return [_out(r) for r in conn.execute(q)]


@router.post("", status_code=201)
def create_product(body: ProductIn, user: CurrentUser):
    with db.write() as conn:
        _check_name(conn, validated(body.name))
        new_id = conn.execute(
            insert(products)
            .values(**body.columns(), **created(user, settings.now()))
            .returning(products.c.id)
        ).scalar_one()
        return _get(conn, new_id)


@router.get("/{product_id}")
def read_product(product_id: int):
    with db.engine().connect() as conn:
        return _get(conn, product_id)


@router.put("/{product_id}")
def update_product(product_id: int, body: ProductIn, user: CurrentUser):
    with db.write() as conn:
        _get(conn, product_id)
        _check_name(conn, validated(body.name), own_id=product_id)
        conn.execute(
            update(products)
            .where(products.c.id == product_id)
            .values(**body.columns(), **changed(user, settings.now()))
        )
        return _get(conn, product_id)


@router.delete("/{product_id}", status_code=204)
def delete_product(product_id: int, user: CurrentUser):
    """Quote and invoice lines made from it keep their description and price, without the link."""
    with db.write() as conn:
        _get(conn, product_id)
        for lines, documents, parent in billing_lines():
            used = select(lines.c[parent]).where(lines.c.product_id == product_id)
            conn.execute(
                update(documents)
                .where(documents.c.id.in_(used))
                .values(**changed(user, settings.now()))
            )
            conn.execute(
                update(lines).where(lines.c.product_id == product_id).values(product_id=None)
            )
        conn.execute(products.delete().where(products.c.id == product_id))
    return Response(status_code=204)
