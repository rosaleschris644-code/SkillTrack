from django.urls import path

from .views import AdminUserListCreateView
from .views import AdminUserStatusView
from .views import AdminAccountSetupTokenIssueView
from .views import AccountSetupCompleteView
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
    path(
        "admin/users/",
        AdminUserListCreateView.as_view(),
        name="admin-user-list-create",
    ),
    path(
        "admin/users/<int:user_id>/status/",
        AdminUserStatusView.as_view(),
        name="admin-user-status",
    ),
    path(
        "admin/users/<int:user_id>/setup-token/",
        AdminAccountSetupTokenIssueView.as_view(),
        name="admin-user-setup-token",
    ),
    path(
        "setup/complete/",
        AccountSetupCompleteView.as_view(),
        name="account-setup-complete",
    ),
]
