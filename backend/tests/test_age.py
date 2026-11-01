from datetime import date

import pytest

from app.models import Person
from app.services.people import age_details
from tests.conftest import make_person


@pytest.mark.parametrize("birthday,today,expected", [
    ((25, 10, 2000), date(2026, 10, 24), (25, 26)),
    ((24, 10, 2000), date(2026, 10, 24), (26, 26)),
    ((23, 10, 2000), date(2026, 10, 24), (26, 27)),
    ((29, 2, 2000), date(2025, 2, 27), (24, 25)),
    ((29, 2, 2000), date(2025, 2, 28), (25, 25)),
    ((29, 2, 2000), date(2024, 2, 28), (23, 24)),
    ((29, 2, 2000), date(2024, 2, 29), (24, 24)),
    ((1, 1, 2027), date(2026, 10, 24), (None, None)),
    ((1, 12, None), date(2026, 10, 24), (None, None)),
    ((None, None, 2000), date(2026, 10, 24), (None, None)),
    ((24, 10, 2026), date(2026, 10, 24), (0, 0)),
])
def test_age_and_next_birthday_age(birthday, today, expected):
    day, month, year = birthday
    person = Person(name="Teste", birth_day=day, birth_month=month, birth_year=year)
    assert age_details(person, today) == expected


def test_profile_returns_calculated_ages_and_updates_after_birth_edit(auth_client):
    today = date.today()
    person = make_person(auth_client, "Ana", birth={"day": today.day, "month": today.month, "year": today.year - 24})
    assert person["current_age"] == 24 and person["next_birthday_age"] == 24
    updated = auth_client.patch(f"/api/people/{person['id']}", json={"birth": {"day": today.day, "month": today.month}}).json()
    assert updated["current_age"] is None and updated["next_birthday_age"] is None
