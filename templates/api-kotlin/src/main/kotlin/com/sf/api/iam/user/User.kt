package com.sf.api.iam.user

data class User(val name: String) {

    companion object {
        val GUEST = User("World")
    }
}
