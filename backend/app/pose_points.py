"""Pontos do corpo de um quadro, em uma lista só de números.

Cada um dos 33 pontos ocupa quatro posições: x, y, z e visibilidade. A ordem é a
de `LANDMARK_NAMES` e não pode mudar, porque é ela que diz de quem é cada número.
Ponto que não foi enviado fica vazio. Quadro sem ninguém guarda a lista vazia.
"""

from .schemas import LANDMARK_NAMES, Landmark

FIELDS = ("x", "y", "z", "visibility")


def pack(landmarks: list[Landmark]) -> list[float | None]:
    if not landmarks:
        return []
    sent = {point.name: point for point in landmarks}
    return [
        getattr(sent[name], field) if name in sent else None
        for name in LANDMARK_NAMES
        for field in FIELDS
    ]


def unpack(points: list[float | None]) -> list[dict]:
    size = len(FIELDS)
    landmarks = [
        {"name": name, **dict(zip(FIELDS, points[start : start + size], strict=True))}
        for start, name in zip(range(0, len(points), size), LANDMARK_NAMES)
    ]
    # Só um ponto que não foi enviado fica sem visibilidade.
    return [point for point in landmarks if point["visibility"] is not None]
