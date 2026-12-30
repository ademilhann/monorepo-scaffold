package com.sf.api.modules.greeting.infrastructure.client

import com.sf.api.iam.user.User
import com.sf.api.modules.greeting.domain.client.AudienceClient
import org.springframework.stereotype.Component

@Component
class AudienceClientImpl : AudienceClient {

    override fun defaultName(): String = User.GUEST.name
}
