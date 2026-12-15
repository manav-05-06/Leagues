import numpy as np

from app.models.dixon_coles import DixonColesModel
from app.reasoning import explain, home_boost, ordinal, ranks, verdict, whole_percents


def toy_model() -> DixonColesModel:
    m = DixonColesModel(league="test")
    m.teams = ["a", "b", "c", "d", "e"]
    m.team_indices = {t: i for i, t in enumerate(m.teams)}
    m.team_names = {"a": "Alpha", "b": "Beta", "c": "Gamma", "d": "Delta", "e": "Epsilon"}
    m.attack = np.array([0.6, 0.2, 0.0, -0.2, -0.6])
    m.defence = np.array([0.5, -0.4, 0.1, 0.0, -0.2])
    m.home_adv = 0.3
    m.rho = -0.05
    m.shrink_k = 0.0
    m.base_rates = {}
    return m


def test_ordinal():
    assert [ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21, 22, 23)] == [
        "1st",
        "2nd",
        "3rd",
        "4th",
        "11th",
        "12th",
        "13th",
        "21st",
        "22nd",
        "23rd",
    ]


def test_ranks_best_is_one_and_ignores_unknown_teams():
    r = ranks(toy_model(), ["a", "b", "c", "d", "e", "zzz"])
    assert r["a"] == {"attack": 1, "defence": 1, "of": 5}
    assert r["e"]["attack"] == 5
    assert r["b"]["defence"] == 5
    assert "zzz" not in r


def test_home_boost_is_the_extra_expected_goals():
    m = toy_model()
    neutral = np.exp(0.6 - (-0.2))
    assert abs(home_boost(m, "a", "e") - neutral * (np.exp(0.3) - 1)) < 1e-9


def test_verdict_wording():
    def p(h, d, a):
        return {
            "home_name": "Alpha",
            "away_name": "Epsilon",
            "win_probability": {"home": h, "draw": d, "away": a},
        }

    assert verdict(p(0.72, 0.18, 0.10)) == "Alpha are clear favourites: 72% to win."
    assert verdict(p(0.2, 0.3, 0.5)) == "Epsilon are favourites (50%), but far from certain."
    assert verdict(p(0.36, 0.30, 0.34)).startswith("Too close to call")
    assert verdict(p(0.29, 0.42, 0.29)).startswith("A draw is the single most likely")


def test_explain_uses_the_model_numbers():
    m = toy_model()
    pred = m.predict_match("a", "e")
    out = explain(m, pred, ["a", "b", "c", "d", "e"], "Test League")
    assert out["verdict"].startswith("Alpha are clear favourites")
    text = " ".join(out["points"])
    assert "Alpha's attack is rated the best in Test League" in text
    assert "Epsilon's defence, rated the 2nd-weakest" in text
    assert "Playing at home is worth about" in text
    assert "Most likely score" in text
    assert out["ranks"]["home"]["attack"] == 1


def test_whole_percents_match_the_site_bar():
    # 38.5% must show as 39%, as on the bar (Python's round() would give 38).
    assert whole_percents({"home": 0.385, "draw": 0.29, "away": 0.325}) == {
        "home": 39,
        "draw": 29,
        "away": 32,
    }
    assert sum(whole_percents({"home": 1 / 3, "draw": 1 / 3, "away": 1 / 3}).values()) == 100

    def p(h, d, a):
        return {
            "home_name": "Espanyol",
            "away_name": "Celta",
            "win_probability": {"home": h, "draw": d, "away": a},
        }

    assert verdict(p(0.385, 0.29, 0.325)) == "Too close to call: no result above 39%, with the draw at 29%."


def test_whole_percents_share_out_the_leftover_like_the_site():
    # Same numbers as the site's PredictionCard test: the two must not drift apart.
    assert whole_percents({"home": 0.0647, "draw": 0.112, "away": 0.8233}) == {
        "home": 7,
        "draw": 11,
        "away": 82,
    }
