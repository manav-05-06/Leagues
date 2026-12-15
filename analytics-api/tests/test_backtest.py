from datetime import UTC, datetime, timedelta

import pytest

from training import backtest
from training.backtest import best_shrink, last_refit, shrink, walk_forward


def test_last_refit_is_the_tuesday_morning_before():
    saturday = datetime(2026, 12, 12, 15, 0, tzinfo=UTC)
    assert last_refit(saturday) == datetime(2026, 12, 8, 4, 0, tzinfo=UTC)
    # Tuesday itself: after the refresh uses the new ratings, before it last week's.
    assert last_refit(datetime(2026, 12, 8, 20, 0, tzinfo=UTC)) == datetime(
        2026, 12, 8, 4, 0, tzinfo=UTC
    )
    assert last_refit(datetime(2026, 12, 8, 1, 0, tzinfo=UTC)) == datetime(
        2026, 12, 1, 4, 0, tzinfo=UTC
    )


def test_shrink_moves_towards_the_usual_rates_and_adds_up():
    out = shrink(
        {"home": 0.8, "draw": 0.1, "away": 0.1}, {"home": 0.4, "draw": 0.3, "away": 0.3}, 0.5
    )
    assert out == pytest.approx({"home": 0.6, "draw": 0.2, "away": 0.2})


def test_best_shrink():
    rates = {"home": 0.5, "draw": 0.25, "away": 0.25}
    sure = {"home": 0.9, "draw": 0.05, "away": 0.05}
    assert best_shrink([], rates) == 0.0
    assert best_shrink([(sure, "home")] * 10, rates) == 0.0  # always right: no need
    assert best_shrink([(sure, "away")] * 10, rates) == 0.5  # always wrong: as much as allowed


def season(weeks: int) -> list[dict]:
    """Four teams, two matches every Saturday."""
    start = datetime(2026, 1, 3, 15, 0, tzinfo=UTC)
    rounds = [("1", "2", "3", "4"), ("3", "1", "4", "2"), ("1", "4", "2", "3")]
    out = []
    for w in range(weeks):
        a, b, c, d = rounds[w % 3]
        for n, (home, away) in enumerate(((a, b), (c, d))):
            out.append(
                {
                    "date": (start + timedelta(weeks=w)).isoformat(),
                    "home_id": home,
                    "away_id": away,
                    "home_goals": (w + n) % 3,
                    "away_goals": n,
                }
            )
    return out


def test_walk_forward_refits_weekly_on_earlier_matches_only(monkeypatch):
    fitted: list[list[dict]] = []
    real_fit = backtest.DixonColesModel.fit

    def spy(self, matches):
        fitted.append(matches)
        return real_fit(self, matches)

    monkeypatch.setattr(backtest.DixonColesModel, "fit", spy)
    matches = season(10)
    # A team nobody has seen before: the site gives it no prediction.
    matches.append({**matches[-1], "home_id": "99"})

    predicted, unrated = walk_forward(matches, "test.1", min_train=12)

    assert [e["match"] for e in predicted] == matches[12:20]
    assert unrated == 1
    assert [len(train) for train in fitted] == [12, 14, 16, 18]  # one refit a week
    for e in predicted:
        assert sum(e["probs"].values()) == pytest.approx(1.0)
