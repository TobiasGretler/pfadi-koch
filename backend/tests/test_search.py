import pytest
from examples import RECIPE

CATALOGUE = "/api/v1/ingredients"
OWNER = {"Authorization": "Bearer owner"}


async def test_private_literal_search_pages_after_filtering(client):
    for token, names in (
        ("owner", ["Weizenmehl", "Apfel", "Maismehl", "100%_Saft", "100ALSaft"]),
        ("other", ["Buchweizenmehl"]),
    ):
        response = await client.post(
            "/api/v1/recipes",
            headers={"Authorization": f"Bearer {token}"},
            json={
                **RECIPE,
                "ingredients": [{"name": name, "amount": "1", "unit": "g"} for name in names],
            },
        )
        assert response.status_code == 201

    for offset, expected in enumerate((["Maismehl"], ["Weizenmehl"], [])):
        page = await client.get(
            CATALOGUE, headers=OWNER, params={"q": " MEHl ", "limit": 1, "offset": offset}
        )
        assert [item["name"] for item in page.json()] == expected

    for term in ("%", "_"):
        matches = await client.get(CATALOGUE, headers=OWNER, params={"q": term})
        assert [item["name"] for item in matches.json()] == ["100%_Saft"]


@pytest.mark.parametrize(
    "params", [{"limit": 0}, {"limit": 101}, {"offset": -1}, {"q": "a" * 256}, {"q": "\x00"}]
)
async def test_search_bounds(client, params):
    response = await client.get(CATALOGUE, headers=OWNER, params=params)
    assert response.status_code == 422
