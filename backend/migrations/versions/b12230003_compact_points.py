"""Pontos do corpo em uma lista por quadro, no lugar de uma linha por ponto.

Os valores são conferidos bit a bit antes de a tabela antiga sair. Se um único
número for diferente, a migração inteira é desfeita.

Revision ID: b12230260003
Revises: b12230260002
"""

import sqlalchemy as sa
from alembic import op

revision = "b12230260003"
down_revision = "b12230260002"
branch_labels = None
depends_on = None

# Cópia da ordem de app/schemas.py no dia desta migração.
NAMES = """
nose left_eye_inner left_eye left_eye_outer right_eye_inner right_eye
right_eye_outer left_ear right_ear mouth_left mouth_right left_shoulder
right_shoulder left_elbow right_elbow left_wrist right_wrist left_pinky
right_pinky left_index right_index left_thumb right_thumb left_hip right_hip
left_knee right_knee left_ankle right_ankle left_heel right_heel
left_foot_index right_foot_index
""".split()
ORDER = "(VALUES {}) AS o (position, name)".format(
    ", ".join(f"({position}, '{name}')" for position, name in enumerate(NAMES))
)
# De volta a uma linha por ponto, a partir da lista.
AS_ROWS = f"""
    SELECT f.id AS frame_id, o.position, o.name,
           f.points[o.position * 4 + 1] AS x, f.points[o.position * 4 + 2] AS y,
           f.points[o.position * 4 + 3] AS z,
           f.points[o.position * 4 + 4] AS visibility
    FROM pose_frames f CROSS JOIN {ORDER}
    WHERE f.points[o.position * 4 + 4] IS NOT NULL
"""


def same_bits(column):
    return f"float8send(n.{column}) IS NOT DISTINCT FROM float8send(a.{column})"


def upgrade():
    connection = op.get_bind()
    postgres = connection.dialect.name == "postgresql"
    if not postgres:
        if connection.scalar(sa.text("SELECT count(*) FROM pose_landmarks")):
            raise RuntimeError("Esta migração só converte dados no PostgreSQL.")
        op.add_column(
            "pose_frames",
            sa.Column("points", sa.JSON(), server_default="{}", nullable=False),
        )
        op.drop_table("pose_landmarks")
        return
    op.execute("LOCK TABLE pose_frames, pose_landmarks IN ACCESS EXCLUSIVE MODE")
    op.add_column(
        "pose_frames",
        sa.Column("points", sa.ARRAY(sa.Float()), server_default="{}", nullable=False),
    )
    # Resultado emitido não muda. Aqui muda só a forma de guardar.
    op.execute("ALTER TABLE pose_frames DISABLE TRIGGER immutable")
    op.execute(
        f"""
        UPDATE pose_frames f SET points = packed.points
        FROM (
            SELECT s.frame_id, array_agg(v.number ORDER BY o.position, v.field) AS points
            FROM (SELECT DISTINCT frame_id FROM pose_landmarks) s
            CROSS JOIN {ORDER}
            LEFT JOIN pose_landmarks l ON l.frame_id = s.frame_id AND l.name = o.name
            CROSS JOIN LATERAL (
                VALUES (1, l.x), (2, l.y), (3, l.z), (4, l.visibility)
            ) AS v (field, number)
            GROUP BY s.frame_id
        ) packed
        WHERE packed.frame_id = f.id
        """
    )
    op.execute("ALTER TABLE pose_frames ENABLE TRIGGER immutable")
    different = connection.scalar(
        sa.text(
            f"""
            SELECT count(*) FROM pose_landmarks a
            FULL JOIN ({AS_ROWS}) n ON n.frame_id = a.frame_id AND n.name = a.name
            WHERE a.id IS NULL OR n.frame_id IS NULL
               OR NOT ({" AND ".join(map(same_bits, ("x", "y", "z", "visibility")))})
            """
        )
    )
    if different:
        raise RuntimeError(f"{different} pontos diferentes. Nada foi alterado.")
    op.create_check_constraint(
        "ck_pose_frames_points", "pose_frames", "cardinality(points) IN (0, 132)"
    )
    op.drop_table("pose_landmarks")


def downgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    op.create_table(
        "pose_landmarks",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "frame_id", sa.String(36), sa.ForeignKey("pose_frames.id"), nullable=False
        ),
        sa.Column("name", sa.String(40), nullable=False),
        sa.Column("x", sa.Float(), nullable=False),
        sa.Column("y", sa.Float(), nullable=False),
        sa.Column("z", sa.Float()),
        sa.Column("visibility", sa.Float(), nullable=False),
        sa.UniqueConstraint("frame_id", "name"),
    )
    if postgres:
        op.execute(
            f"""
            INSERT INTO pose_landmarks (id, frame_id, name, x, y, z, visibility)
            SELECT gen_random_uuid()::text, frame_id, name, x, y, z, visibility
            FROM ({AS_ROWS}) n ORDER BY frame_id, position
            """
        )
        op.execute(
            "CREATE TRIGGER immutable BEFORE UPDATE OR TRUNCATE ON pose_landmarks "
            "FOR EACH STATEMENT EXECUTE FUNCTION kinua_immutable()"
        )
        op.drop_constraint("ck_pose_frames_points", "pose_frames", type_="check")
    op.drop_column("pose_frames", "points")
