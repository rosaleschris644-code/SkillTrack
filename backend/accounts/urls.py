from django.urls import path

from .views import CurrentUserView
from .views import LoginView
from .views import LogoutView
from .views import RefreshView
from .views import StudentListView

app_name = "accounts"

urlpatterns = [
    path("login/", LoginView.as_view(), name="login"),
    path("refresh/", RefreshView.as_view(), name="refresh"),
    path("me/", CurrentUserView.as_view(), name="me"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("students/", StudentListView.as_view(), name="students"),
]
