from decimal import Decimal

OWNER = {"Authorization": "Bearer owner"}
OTHER = {"Authorization": "Bearer other"}
API = "/api/v1"


async def test_five_day_camp_from_recipes_to_private_grocery_list(client):
    # Worked example: every morning 100 g flour and 1 TL oil (10 people),
    # every lunch 0.5 kg and 1 EL (20 people), every dinner 1 ml (30 people).
    # Five days => 5 × (100 + 1,000) g and 5 × (5 + 30 + 3) ml.
    catalogue = {}
    recipes = []
    for title, meal, lines in (
        (
            "Pfannkuchen",
            "breakfast",
            [
                ("Mehl", "100", "g"),
                ("Öl", "1", "TL"),
                ("Apfel", "1", "Stk"),
                ("Salz", "1", "Prise"),
            ],
        ),
        (
            "Fladenbrot",
            "lunch",
            [
                ("Mehl", "0.5", "kg"),
                ("Öl", "1", "EL"),
                ("Salz", "1", "Prise"),
                ("Erbsen", "1", "Dose"),
            ],
        ),
        (
            "Gemüsesuppe",
            "dinner",
            [
                ("Öl", "1", "ml"),
                ("Erbsen", "1", "Pkg"),
                ("Mehl fein", "1", "g"),
                ("Salz", "1", "Prise"),
            ],
        ),
        (
            "Apfelküchlein",
            "breakfast",
            [
                ("Mehl", "100", "g"),
                ("Öl", "1", "TL"),
                ("Apfel", "1", "Stk"),
                ("Salz", "1", "Prise"),
            ],
        ),
        (
            "Lagerpizza",
            "lunch",
            [
                ("Mehl", "0.5", "kg"),
                ("Öl", "1", "EL"),
                ("Salz", "1", "Prise"),
                ("Erbsen", "1", "Dose"),
            ],
        ),
    ):
        response = await client.post(
            f"{API}/recipes",
            headers=OWNER,
            json={
                "title": title,
                "meal_type": meal,
                "base_servings": 10,
                "allergens": ["gluten"]
                if any(name.startswith("Mehl") for name, *_ in lines)
                else [],
                "dietary_labels": ["vegetarian"],
                "ingredients": [
                    {
                        "amount": amount,
                        "unit": unit,
                        **(
                            {"ingredient_id": catalogue[name]}
                            if name in catalogue
                            else {
                                "name": name,
                                "category": "Backwaren" if name.startswith("Mehl") else "Vorrat",
                            }
                        ),
                    }
                    for name, amount, unit in lines
                ],
            },
        )
        assert response.status_code == 201, response.text
        recipe = response.json()
        recipes.append(recipe["id"])
        catalogue.update({item["name"]: item["ingredient_id"] for item in recipe["ingredients"]})
        assert len(recipe["ingredients"]) == 4
        assert recipe["dietary_labels"] == ["vegetarian"]

    response = await client.post(
        f"{API}/camps",
        headers=OWNER,
        json={
            "name": "Fünftägiges Sommerlager",
            "location": "Bern",
            "headcount": 20,
            "start_date": "2027-07-01",
            "end_date": "2027-07-05",
        },
    )
    assert response.status_code == 201
    camp_id = response.json()["id"]
    menu = f"{API}/camps/{camp_id}/menu"
    first_plan = await client.post(menu, headers=OWNER)
    assert first_plan.status_code in (200, 201), first_plan.text
    assert (await client.post(menu, headers=OWNER)).json()["menu_plan"]["id"] == first_plan.json()[
        "menu_plan"
    ]["id"]
    revision = first_plan.json()["menu_plan"]["updated_at"]
    for day in range(1, 6):
        for meal, index, people in (
            ("breakfast", 0 if day < 4 else 3, 10),
            ("lunch", 1 if day < 4 else 4, 20),
            ("dinner", 2, 30),
        ):
            saved = await client.patch(
                f"{menu}/entries/{day}/{meal}",
                headers=OWNER,
                params={"expected_updated_at": revision},
                json={
                    "recipe_id": recipes[index],
                    "headcount": people,
                },
            )
            assert saved.status_code == 200, saved.text
            revision = saved.json()["menu_plan"]["updated_at"]
    assert len((await client.get(menu, headers=OWNER)).json()["menu_plan"]["entries"]) == 15
    assert (await client.get(menu, headers=OTHER)).status_code == 404
    assert (await client.get(f"{API}/recipes/{recipes[0]}", headers=OTHER)).status_code == 404
    assert (await client.delete(f"{API}/recipes/{recipes[0]}", headers=OWNER)).status_code == 409
    shopping = f"{API}/shopping-lists/camps/{camp_id}"
    assert (await client.post(f"{shopping}/generate", headers=OTHER, json={})).status_code == 404
    result = await client.post(f"{shopping}/generate", headers=OWNER, json={})
    assert result.status_code in (200, 201), result.text
    assert {
        (item["ingredient_name"], item["unit"]): Decimal(item["amount"])
        for item in result.json()["items"]
    } == {
        ("Mehl", "g"): 5500,
        ("Öl", "ml"): 190,
        ("Apfel", "Stk"): 5,
        ("Salz", "Prise"): 30,
        ("Erbsen", "Dose"): 10,
        ("Erbsen", "Pkg"): 15,
        ("Mehl fein", "g"): 15,
    }
    assert (await client.get(f"{API}/shopping-lists", headers=OTHER)).json() == []
