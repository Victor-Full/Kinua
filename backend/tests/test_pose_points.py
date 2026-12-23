from app.pose_points import pack, unpack
from app.schemas import LANDMARK_NAMES, Landmark


def test_values_come_back_identical():
    sent = [
        Landmark(
            name=name,
            x=0.1 + i / 30,
            y=-1e-17 * i,
            z=None if i % 5 == 0 else -i / 70,
            visibility=i / 33,
        )
        for i, name in enumerate(LANDMARK_NAMES[:20])
    ]
    points = pack(sent)
    assert len(points) == 132
    assert unpack(points) == [point.model_dump() for point in sent]


def test_partial_pose_keeps_each_point_in_its_place():
    knee = Landmark(name="left_knee", x=0.4, y=0.6, visibility=0)
    nose = Landmark(name="nose", x=0.5, y=0.1, z=0.2, visibility=1)
    assert unpack(pack([knee, nose])) == [nose.model_dump(), knee.model_dump()]


def test_frame_without_a_person_is_empty():
    assert pack([]) == []
    assert unpack([]) == []


def test_order_never_changes():
    # A posição na lista diz de qual ponto do corpo é o número já gravado.
    assert (
        LANDMARK_NAMES
        == (
            "nose left_eye_inner left_eye left_eye_outer right_eye_inner right_eye "
            "right_eye_outer left_ear right_ear mouth_left mouth_right left_shoulder "
            "right_shoulder left_elbow right_elbow left_wrist right_wrist left_pinky "
            "right_pinky left_index right_index left_thumb right_thumb left_hip right_hip "
            "left_knee right_knee left_ankle right_ankle left_heel right_heel "
            "left_foot_index right_foot_index"
        ).split()
    )
